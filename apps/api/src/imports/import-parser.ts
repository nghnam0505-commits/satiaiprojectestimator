/**
 * Phân tích dữ liệu thô từ Excel (do document-processor trả về) theo mapping cột người dùng đã chọn.
 * Hàm thuần – không truy cập DB – để kiểm thử độc lập (Phần 18 Master Prompt).
 *
 * Quy tắc an toàn:
 * - Ô lỗi (#REF!, #DIV/0!...) hoặc công thức chưa có giá trị tính sẵn → LỖI, giá trị = null (không bao giờ nhập thành tiền).
 * - Giá thị trường / giá đã thầu chỉ là THAM KHẢO, không phải giá nhập.
 * - Dòng mô tả tiếp nối (không STT, không ĐVT, không số lượng, không giá) được gộp vào hạng mục phía trên.
 */
import { Prisma } from '@prisma/client';
import { normalizeVi, parentLineNo, unitCode, type ImportColumnRole } from '@sati/shared-types';

export interface RawCell {
  v: string | boolean | null;
  t: 'n' | 's' | 'b' | 'd' | 'e';
  f: string | null;
  err?: string;
  noCache?: boolean;
}
export interface RawRow {
  row: number;
  cells: Record<string, RawCell>;
}

export const NUMERIC_ROLES = [
  'quantity', 'selling_unit_price', 'selling_amount', 'purchase_unit_price', 'purchase_amount',
  'market_unit_price', 'awarded_unit_price',
] as const;
export type NumericRole = (typeof NUMERIC_ROLES)[number];
const TEXT_ROLES = ['line_no', 'material_code', 'description', 'origin', 'brand', 'model', 'unit', 'note'] as const;
type TextRole = (typeof TEXT_ROLES)[number];

export interface RowIssue {
  field: string;
  cell?: string;
  message: string;
}

export interface ParsedImportRow {
  rowNumber: number;
  mergedRows: number[];
  lineNo: string | null;
  parentLineNo: string | null;
  isGroup: boolean;
  raw: Record<string, RawCell>;
  parsed: {
    name: string | null;
    specification: string | null;
    materialCode: string | null;
    origin: string | null;
    brand: string | null;
    model: string | null;
    unit: string | null;
    unitCode: string | null;
    note: string | null;
    /** Chuỗi số thập phân (4 chữ số lẻ) hoặc null */
    numbers: Partial<Record<NumericRole, string | null>>;
  };
  errors: RowIssue[];
  warnings: RowIssue[];
}

export interface ParseResult {
  rows: ParsedImportRow[];
  skipped: { row: number; reason: string }[];
}

const TOTAL_ROW =
  /^(tong cong|tong gia tri|tong tien|tong so tien|tong\s*[:(]|tong$|cong\s*[:(]|cong$|cong hang muc|so tien bang chu|bang chu|thue vat|thue gtgt|vat\s*[:(\d]|chiet khau|lam tron)/;
const MONEY_PAIRS: [NumericRole, NumericRole, string][] = [
  ['selling_unit_price', 'selling_amount', 'bán'],
  ['purchase_unit_price', 'purchase_amount', 'nhập'],
];

function text(cell: RawCell | undefined): string | null {
  if (!cell || cell.v === null || cell.t === 'e') return null;
  const s = String(cell.v).replace(/\r\n/g, '\n').trim();
  return s === '' ? null : s;
}

/** Đọc số: chấp nhận số Excel, hoặc chuỗi "1.250.000" / "1,250,000" / "1250000.5". */
export function parseNumber(cell: RawCell | undefined): { value: Prisma.Decimal | null; error?: string } {
  if (!cell) return { value: null };
  if (cell.t === 'e') return { value: null, error: `Ô lỗi ${cell.err ?? cell.v ?? ''} – không nhập thành số` };
  if (cell.noCache) return { value: null, error: 'Công thức chưa có giá trị tính sẵn – mở và lưu lại file bằng Excel' };
  if (cell.v === null) return { value: null };
  if (cell.t === 'b' || cell.t === 'd') return { value: null, error: 'Không phải số' };
  let s = String(cell.v).trim().replace(/\s/g, '');
  if (s === '' || s === '-') return { value: null };
  if (cell.t === 's') {
    s = s.replace(/(đ|vnđ|vnd)$/i, '');
    if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
    else if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(s)) return { value: null, error: `"${String(cell.v).slice(0, 40)}" không phải số` };
  }
  try {
    const d = new Prisma.Decimal(s);
    if (!d.isFinite()) return { value: null, error: 'Không phải số' };
    return { value: d.toDecimalPlaces(4) };
  } catch {
    return { value: null, error: 'Không phải số' };
  }
}

export interface ParseOptions {
  mergeContinuationRows: boolean;
}

export function parseImportRows(rawRows: RawRow[], mapping: Record<string, ImportColumnRole>, opts: ParseOptions): ParseResult {
  const colOf = new Map<ImportColumnRole, string>();
  for (const [col, role] of Object.entries(mapping)) if (role !== 'ignore' && !colOf.has(role)) colOf.set(role, col);
  const cell = (r: RawRow, role: ImportColumnRole) => {
    const c = colOf.get(role);
    return c ? r.cells[c] : undefined;
  };
  const mappedCols = new Set(colOf.values());

  const rows: ParsedImportRow[] = [];
  const skipped: ParseResult['skipped'] = [];
  let current: ParsedImportRow | null = null;

  for (const r of rawRows) {
    const relevant = Object.keys(r.cells).filter((c) => mappedCols.has(c));
    if (relevant.length === 0) continue;
    const t = Object.fromEntries(TEXT_ROLES.map((role) => [role, text(cell(r, role))])) as Record<TextRole, string | null>;
    const head = normalizeVi(t.line_no ?? t.description ?? '');
    if (!t.unit && (TOTAL_ROW.test(head) || TOTAL_ROW.test(normalizeVi(t.description ?? '')))) {
      skipped.push({ row: r.row, reason: 'Dòng tổng / thuế / bằng chữ' });
      current = null;
      continue;
    }

    const errors: RowIssue[] = [];
    const warnings: RowIssue[] = [];
    const numbers: ParsedImportRow['parsed']['numbers'] = {};
    let hasNonZeroNumber = false;
    for (const role of NUMERIC_ROLES) {
      const col = colOf.get(role);
      if (!col) continue;
      const res = parseNumber(r.cells[col]);
      if (res.error) errors.push({ field: role, cell: `${col}${r.row}`, message: res.error });
      else if (res.value && res.value.isNegative()) {
        errors.push({ field: role, cell: `${col}${r.row}`, message: 'Giá trị âm không hợp lệ' });
        numbers[role] = null;
        continue;
      }
      numbers[role] = res.value ? res.value.toFixed(4) : null;
      if (res.value && !res.value.isZero()) hasNonZeroNumber = true;
    }

    // Dòng mô tả tiếp nối của hạng mục phía trên
    const isContinuation = !t.line_no && !t.unit && !t.material_code && !hasNonZeroNumber && !!t.description;
    if (isContinuation && opts.mergeContinuationRows && current) {
      current.parsed.specification = [current.parsed.specification, t.description].filter(Boolean).join('\n');
      current.mergedRows.push(r.row);
      // Lỗi ở dòng tiếp nối (vd. #DIV/0! ở cột tỷ lệ) không ảnh hưởng hạng mục nếu không phải cột đã map có giá trị
      continue;
    }

    const desc = t.description;
    const [firstLine, ...rest] = (desc ?? '').split('\n');
    const name = firstLine?.trim() ? firstLine.trim().slice(0, 500) : null;
    const spec = rest.join('\n').trim() || null;
    const row: ParsedImportRow = {
      rowNumber: r.row,
      mergedRows: [],
      lineNo: t.line_no ? t.line_no.slice(0, 30) : null,
      parentLineNo: parentLineNo(t.line_no),
      isGroup: false,
      raw: r.cells,
      parsed: {
        name, specification: spec, materialCode: t.material_code, origin: t.origin, brand: t.brand, model: t.model,
        unit: t.unit, unitCode: t.unit ? unitCode(t.unit) : null, note: t.note, numbers,
      },
      errors,
      warnings,
    };
    if (!name) errors.push({ field: 'description', message: 'Thiếu mô tả / tên hạng mục' });

    for (const [p, a, label] of MONEY_PAIRS) {
      const q = numbers.quantity, up = numbers[p], amt = numbers[a];
      if (q && up && amt) {
        const expected = new Prisma.Decimal(q).mul(up);
        const diff = expected.sub(amt).abs();
        const tol = Prisma.Decimal.max(1, new Prisma.Decimal(amt).abs().mul('0.0001'));
        if (diff.gt(tol)) {
          warnings.push({ field: a, message: `Thành tiền ${label} (${amt}) ≠ số lượng × đơn giá (${expected.toFixed(0)})` });
        }
      }
    }
    rows.push(row);
    current = row;
  }

  // Nhóm: hạng mục có hạng mục con (STT "5" khi có "5.1"), hoặc dòng có STT nhưng không ĐVT/số lượng/giá
  const parents = new Set(rows.map((r) => r.parentLineNo).filter((x): x is string => !!x));
  const seen = new Map<string, number>();
  const seenName = new Map<string, number>();
  for (const r of rows) {
    const nums = Object.values(r.parsed.numbers).filter((v) => v && !new Prisma.Decimal(v).isZero());
    if ((r.lineNo && parents.has(r.lineNo)) || (r.lineNo && !r.parsed.unit && nums.length === 0)) {
      r.isGroup = true;
      r.errors = r.errors.filter((e) => e.field === 'description');
      continue;
    }
    if (!r.parsed.unit) r.errors.push({ field: 'unit', message: 'Thiếu đơn vị tính' });
    if (colOf.has('quantity') && !r.parsed.numbers.quantity) r.warnings.push({ field: 'quantity', message: 'Chưa có số lượng' });
    if (r.lineNo) {
      const prev = seen.get(r.lineNo);
      if (prev) r.warnings.push({ field: 'line_no', message: `STT ${r.lineNo} trùng với dòng ${prev}` });
      else seen.set(r.lineNo, r.rowNumber);
    }
    if (r.parsed.name) {
      const key = `${normalizeVi(r.parsed.name)}|${normalizeVi(r.parsed.model)}`;
      const prev = seenName.get(key);
      if (prev) r.warnings.push({ field: 'description', message: `Trùng tên hạng mục với dòng ${prev} trong file` });
      else seenName.set(key, r.rowNumber);
    }
    const pp = r.parsed.numbers.purchase_unit_price;
    if (colOf.has('purchase_unit_price') && (!pp || new Prisma.Decimal(pp).isZero())) {
      r.warnings.push({ field: 'purchase_unit_price', message: 'Chưa có đơn giá nhập (trống hoặc bằng 0)' });
    }
  }
  return { rows, skipped };
}
