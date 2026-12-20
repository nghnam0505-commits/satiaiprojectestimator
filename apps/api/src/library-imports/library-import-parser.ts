/**
 * Đọc file Excel thư viện (vật tư, nhà cung cấp, định mức, đơn giá nhân công) và kiểm tra từng dòng.
 * Hàm thuần – không truy cập DB – để kiểm thử độc lập. Đối chiếu trùng với thư viện làm ở service.
 *
 * Quy tắc an toàn:
 * - Ô lỗi (#REF!, #DIV/0!…) hoặc công thức chưa có giá trị tính sẵn → LỖI, không nhập thành số.
 * - Không đoán số: "1.250.000" và "1,250,000" đọc là một triệu hai trăm năm mươi nghìn; chuỗi khác dạng số → LỖI.
 * - Dòng trống bị bỏ qua; dòng thiếu cột bắt buộc → LỖI (không nhập).
 */
import ExcelJS from 'exceljs';
import { ZodError, type ZodTypeAny } from 'zod';
import {
  DISCIPLINES, LIBRARY_IMPORT_FIELDS, LIBRARY_IMPORT_MAX_ROWS, NORM_TYPES, laborRateSchema, normSchema, normalizeVi, supplierSchema,
  type LibraryImportKind,
} from '@sati/shared-types';

export interface CellVal {
  /** Chuỗi đã cắt khoảng trắng (số/ngày cũng có dạng chữ) hoặc null nếu trống */
  text: string | null;
  number: number | null;
  date: Date | null;
  error?: string;
}
export interface SheetRow {
  row: number;
  cells: Record<string, CellVal>;
}
export interface SheetData {
  sheets: string[];
  sheetName: string;
  /** { "A": "Tên vật tư", … } – tiêu đề ở dòng headerRow */
  headers: Record<string, string>;
  rows: SheetRow[];
  /** Tổng số dòng có dữ liệu dưới tiêu đề (trước khi cắt theo giới hạn) */
  totalRows: number;
}

export class SheetError extends Error {}

function colLetter(n: number): string {
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function toCell(value: ExcelJS.CellValue): CellVal {
  const empty: CellVal = { text: null, number: null, date: null };
  if (value === null || value === undefined) return empty;
  if (typeof value === 'number') return { text: String(value), number: Number.isFinite(value) ? value : null, date: null };
  if (typeof value === 'string') {
    const t = value.replace(/\r\n/g, '\n').trim();
    return { text: t === '' ? null : t, number: null, date: null };
  }
  if (typeof value === 'boolean') return { text: value ? 'TRUE' : 'FALSE', number: null, date: null };
  if (value instanceof Date) return { text: value.toISOString().slice(0, 10), number: null, date: value };
  if (typeof value === 'object') {
    if ('error' in value && value.error) return { ...empty, error: `Ô lỗi ${String(value.error)}` };
    if ('formula' in value || 'sharedFormula' in value) {
      const r = (value as { result?: ExcelJS.CellValue }).result;
      if (r === undefined || r === null) return { ...empty, error: 'Công thức chưa có giá trị tính sẵn – mở file bằng Excel, lưu lại rồi tải lên' };
      if (typeof r === 'object' && r !== null && 'error' in r) return { ...empty, error: `Ô lỗi ${String((r as { error: unknown }).error)}` };
      return toCell(r as ExcelJS.CellValue);
    }
    if ('richText' in value && Array.isArray(value.richText)) return toCell(value.richText.map((p) => p.text).join(''));
    if ('text' in value) return toCell(String((value as { text: unknown }).text ?? ''));
  }
  return { text: String(value), number: null, date: null };
}

/** Đọc một sheet: tiêu đề ở headerRow, dữ liệu từ dòng sau đó, bỏ dòng trống. */
export async function readSheet(buffer: Buffer, opts: { sheetName?: string; headerRow: number }): Promise<SheetData> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch {
    throw new SheetError('Không đọc được file. Chỉ hỗ trợ Excel .xlsx (file .xls cũ: mở bằng Excel và lưu lại dạng .xlsx).');
  }
  const sheets = wb.worksheets.map((w) => w.name);
  if (!sheets.length) throw new SheetError('File không có sheet nào');
  const ws = opts.sheetName ? wb.getWorksheet(opts.sheetName) : wb.worksheets.find((w) => normalizeVi(w.name) !== 'huong dan') ?? wb.worksheets[0];
  if (!ws) throw new SheetError(`Không có sheet "${opts.sheetName}"`);

  const headers: Record<string, string> = {};
  const hr = ws.getRow(opts.headerRow);
  hr.eachCell({ includeEmpty: false }, (cell, col) => {
    const t = toCell(cell.value).text;
    if (t) headers[colLetter(col)] = t.replace(/\s+/g, ' ');
  });
  if (!Object.keys(headers).length) throw new SheetError(`Dòng ${opts.headerRow} của sheet "${ws.name}" không có tiêu đề cột`);

  const rows: SheetRow[] = [];
  let totalRows = 0;
  for (let r = opts.headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const cells: Record<string, CellVal> = {};
    let hasValue = false;
    row.eachCell({ includeEmpty: false }, (cell, col) => {
      const c = toCell(cell.value);
      if (c.text !== null || c.error) {
        cells[colLetter(col)] = c;
        hasValue = true;
      }
    });
    if (!hasValue) continue;
    totalRows++;
    if (rows.length < LIBRARY_IMPORT_MAX_ROWS) rows.push({ row: r, cells });
  }
  return { sheets, sheetName: ws.name, headers, rows, totalRows };
}

/** Đọc số kiểu Việt Nam: 1.250.000 / 1,250,000 / 1250000,5 / 1250000.5; bỏ "đ", "VNĐ". */
export function parseNumberText(c: CellVal | undefined): { value: string | null; error?: string } {
  if (!c) return { value: null };
  if (c.error) return { value: null, error: c.error };
  if (c.number !== null) return { value: String(c.number) };
  if (!c.text) return { value: null };
  let s = c.text.replace(/\s/g, '').replace(/(đ|vnđ|vnd|đồng)$/i, '');
  if (s === '' || s === '-') return { value: null };
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
  else if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(,\d{3})+\.\d+$/.test(s)) s = s.replace(/,/g, '');
  else if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return { value: null, error: `"${c.text.slice(0, 40)}" không phải số` };
  return { value: s };
}

/** Ngày: ô ngày Excel, dd/mm/yyyy, d-m-yyyy, yyyy-mm-dd → "yyyy-mm-dd". */
export function parseDateText(c: CellVal | undefined): { value: string | null; error?: string } {
  if (!c) return { value: null };
  if (c.error) return { value: null, error: c.error };
  if (c.date) return { value: c.date.toISOString().slice(0, 10) };
  if (!c.text) return { value: null };
  const t = c.text.trim();
  let y: number, m: number, d: number;
  let mt = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (mt) [y, m, d] = [Number(mt[1]), Number(mt[2]), Number(mt[3])];
  else if ((mt = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t))) [d, m, y] = [Number(mt[1]), Number(mt[2]), Number(mt[3])];
  else return { value: null, error: `Ngày "${t.slice(0, 30)}" không hợp lệ (dùng dd/mm/yyyy)` };
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const dt = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== iso) return { value: null, error: `Ngày "${t}" không có thật` };
  return { value: iso };
}

export interface RowIssue {
  field: string;
  message: string;
}
export interface ParsedLibraryRow {
  row: number;
  /** Giá trị đã chuẩn hóa theo trường */
  values: Record<string, string | null>;
  errors: RowIssue[];
  warnings: RowIssue[];
}

function resolveNormType(v: string | null): string | null {
  if (!v) return null;
  const up = v.trim().toUpperCase();
  if (up in NORM_TYPES) return up;
  const n = normalizeVi(v);
  const hit = Object.entries(NORM_TYPES).find(([, label]) => normalizeVi(label) === n || normalizeVi(label).replace(/^dinh muc /, '') === n);
  return hit ? hit[0] : null;
}

export function resolveDiscipline(v: string | null): string | null {
  if (!v) return null;
  const up = v.trim().toUpperCase();
  if (up in DISCIPLINES) return up;
  const n = normalizeVi(v);
  const hit = Object.entries(DISCIPLINES).find(([, label]) => normalizeVi(label) === n);
  return hit ? hit[0] : null;
}

function zodIssues(schema: ZodTypeAny, input: unknown): RowIssue[] {
  const clean = Object.fromEntries(Object.entries(input as Record<string, unknown>).filter(([, v]) => v !== null && v !== undefined));
  const r = schema.safeParse(clean);
  if (r.success) return [];
  return (r.error as ZodError).issues.map((i) => ({ field: String(i.path[0] ?? ''), message: i.message }));
}

/** Kiểm tra từng dòng theo loại thư viện. mapping: { field: "A" }. */
export function parseLibraryRows(kind: LibraryImportKind, rows: SheetRow[], mapping: Record<string, string>): ParsedLibraryRow[] {
  const fields = LIBRARY_IMPORT_FIELDS[kind];
  const out: ParsedLibraryRow[] = [];
  const seenCode = new Map<string, number>();
  const seenName = new Map<string, number>();

  for (const r of rows) {
    const cell = (key: string) => (mapping[key] ? r.cells[mapping[key]] : undefined);
    // Bỏ dòng không có dữ liệu ở các cột đã chọn
    if (!fields.some((fl) => cell(fl.key)?.text || cell(fl.key)?.error)) continue;
    const values: Record<string, string | null> = {};
    const errors: RowIssue[] = [];
    const warnings: RowIssue[] = [];
    for (const fl of fields) {
      const c = cell(fl.key);
      if (fl.key === 'value' || fl.key === 'rate') {
        const n = parseNumberText(c);
        if (n.error) errors.push({ field: fl.key, message: n.error });
        values[fl.key] = n.value;
      } else if (fl.key === 'effectiveFrom') {
        const d = parseDateText(c);
        if (d.error) errors.push({ field: fl.key, message: d.error });
        values[fl.key] = d.value;
      } else {
        if (c?.error) errors.push({ field: fl.key, message: c.error });
        values[fl.key] = c?.text ?? null;
      }
      if (fl.required && values[fl.key] === null && !errors.some((e) => e.field === fl.key)) {
        errors.push({ field: fl.key, message: `Thiếu "${fl.header}"` });
      }
    }

    // Kiểm tra theo đúng quy tắc của form nhập tay
    if (kind === 'MATERIAL') {
      if (values.code) {
        values.code = values.code.toUpperCase();
        if (!/^[A-Z0-9_.\-/]+$/.test(values.code) || values.code.length > 50) errors.push({ field: 'code', message: 'Mã vật tư chỉ gồm chữ không dấu, số và _ . - / (tối đa 50 ký tự)' });
      }
      if (values.name && values.name.length > 500) errors.push({ field: 'name', message: 'Tên tối đa 500 ký tự' });
      if (values.unit && values.unit.length > 50) errors.push({ field: 'unit', message: 'Đơn vị tối đa 50 ký tự' });
      for (const [k, max] of [['brand', 100], ['model', 150], ['origin', 100]] as const) {
        if (values[k] && values[k]!.length > max) errors.push({ field: k, message: `Tối đa ${max} ký tự` });
      }
      if (values.discipline) {
        const d = resolveDiscipline(values.discipline);
        if (!d) warnings.push({ field: 'discipline', message: `Không nhận ra bộ môn "${values.discipline}" – để trống` });
        values.discipline = d;
      }
    } else if (kind === 'SUPPLIER') {
      if (values.taxCode) values.taxCode = values.taxCode.replace(/\s/g, '');
      errors.push(...zodIssues(supplierSchema, { ...values, isActive: true }));
    } else if (kind === 'NORM') {
      if (values.code) values.code = values.code.toUpperCase();
      if (values.normType) {
        const t = resolveNormType(values.normType);
        if (!t) errors.push({ field: 'normType', message: `Loại định mức "${values.normType}" không hợp lệ` });
        else values.normType = t;
      }
      if (!errors.length) errors.push(...zodIssues(normSchema, values));
      if (!values.referenceSource) warnings.push({ field: 'referenceSource', message: 'Chưa ghi nguồn tham chiếu' });
    } else if (kind === 'LABOR_RATE') {
      if (values.code) values.code = values.code.toUpperCase();
      if (!errors.length) errors.push(...zodIssues(laborRateSchema, values));
    }

    // Trùng trong cùng file
    const codeKey = kind === 'SUPPLIER' ? values.taxCode : kind === 'MATERIAL' ? values.code : values.code;
    if (codeKey) {
      const prev = seenCode.get(codeKey);
      if (prev) errors.push({ field: kind === 'SUPPLIER' ? 'taxCode' : 'code', message: `Trùng ${kind === 'SUPPLIER' ? 'mã số thuế' : 'mã'} với dòng ${prev} trong file` });
      else seenCode.set(codeKey, r.row);
    }
    if ((kind === 'MATERIAL' || kind === 'SUPPLIER') && values.name) {
      const key = `${normalizeVi(values.name)}|${normalizeVi(values.model ?? '')}`;
      const prev = seenName.get(key);
      if (prev) warnings.push({ field: 'name', message: `Trùng tên với dòng ${prev} trong file` });
      else seenName.set(key, r.row);
    }
    out.push({ row: r.row, values, errors: dedupe(errors), warnings });
  }
  return out;
}

function dedupe(list: RowIssue[]): RowIssue[] {
  const seen = new Set<string>();
  return list.filter((i) => {
    const k = `${i.field}|${i.message}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** File mẫu: sheet "Dữ liệu" chỉ có tiêu đề (không có dữ liệu mẫu), sheet "Hướng dẫn" mô tả từng cột + ví dụ. */
export async function buildTemplate(kind: LibraryImportKind, kindLabel: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SATI AI Project Estimator';
  const fields = LIBRARY_IMPORT_FIELDS[kind];
  const data = wb.addWorksheet('Dữ liệu', { views: [{ state: 'frozen', ySplit: 1 }] });
  data.columns = fields.map((fl) => ({ header: fl.required ? `${fl.header} *` : fl.header, key: fl.key, width: Math.max(14, fl.header.length + 6) }));
  const head = data.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
  head.alignment = { vertical: 'middle', wrapText: true };
  head.height = 30;
  fields.forEach((fl, i) => {
    const col = data.getColumn(i + 1);
    if (fl.key === 'code' || fl.key === 'taxCode' || fl.key === 'model' || fl.key === 'phone') col.numFmt = '@';
  });

  const guide = wb.addWorksheet('Hướng dẫn');
  guide.columns = [{ header: 'Cột', width: 26 }, { header: 'Bắt buộc', width: 10 }, { header: 'Giải thích', width: 70 }, { header: 'Ví dụ', width: 34 }];
  guide.getRow(1).font = { bold: true };
  for (const fl of fields) guide.addRow([fl.header, fl.required ? 'Có' : '', fl.help, fl.example]);
  guide.addRow([]);
  guide.addRow([`Nhập ${kindLabel.toLowerCase()} ở sheet "Dữ liệu", mỗi dòng một bản ghi. Cột có dấu * là bắt buộc. Ví dụ ở trên chỉ để tham khảo – không nằm trong sheet dữ liệu.`]);
  guide.addRow(['Hệ thống luôn cho xem trước và chỉ ghi khi bạn bấm Xác nhận. Dữ liệu đã có không bị ghi đè.']);
  guide.getColumn(3).alignment = { wrapText: true, vertical: 'top' };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
