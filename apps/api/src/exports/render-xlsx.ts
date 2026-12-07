import ExcelJS from 'exceljs';
import { DocColumn, DocModel, DocRow, DocTable, formatCell } from './doc-model';

const NAVY = 'FF1E3A5F';
const GROUP1 = 'FFDCE6F2';
const GROUP2 = 'FFF2F5F9';
const thin = { style: 'thin' as const, color: { argb: 'FFB0B7C3' } };
const border = { top: thin, left: thin, bottom: thin, right: thin };
const NUM_FMT: Record<string, string> = { money: '#,##0', qty: '#,##0.####', pct: '0.00%' };

/**
 * Giá trị ô: tiền / số lượng / tỷ lệ ghi dạng SỐ để Excel tính tiếp được (có định dạng hiển thị),
 * nhưng chỉ khi chuyển sang số không mất chính xác; ngược lại ghi dạng chuỗi đã định dạng.
 */
function cellValue(v: string | null | undefined, kind: DocColumn['kind']): string | number | null {
  if (v === null || v === undefined || v === '') return null;
  if (kind === 'money' || kind === 'qty' || kind === 'pct') {
    const n = Number(v);
    if (Number.isFinite(n) && (kind !== 'money' || Number.isSafeInteger(n)) && String(n) === v.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')) return n;
    return formatCell(v, kind);
  }
  return v;
}

function header(ws: ExcelJS.Worksheet, wb: ExcelJS.Workbook, m: DocModel, width: number): number {
  let r = 1;
  if (m.logo) {
    const id = wb.addImage({ buffer: m.logo.data as unknown as ExcelJS.Buffer, extension: m.logo.ext });
    ws.addImage(id, { tl: { col: 0, row: 0 }, ext: { width: 110, height: 55 } });
  }
  const put = (text: string, opts: Partial<ExcelJS.Font> = {}, align: 'left' | 'center' = 'left', startCol = m.logo ? 3 : 1) => {
    ws.mergeCells(r, startCol, r, width);
    const c = ws.getCell(r, startCol);
    c.value = text;
    c.font = { name: 'Arial', size: 10, ...opts };
    c.alignment = { horizontal: align, vertical: 'middle', wrapText: true };
    r++;
  };
  if (m.company) {
    put(m.company.name.toUpperCase(), { bold: true, size: 12, color: { argb: NAVY } });
    const info = [m.company.address, [m.company.taxCode && `MST: ${m.company.taxCode}`, m.company.phone && `ĐT: ${m.company.phone}`, m.company.email, m.company.website].filter(Boolean).join(' · ')].filter(Boolean);
    for (const i of info) put(i as string, { size: 9 });
  }
  while (r < 4) r++;
  if (m.confidential) put(m.confidential, { bold: true, color: { argb: 'FFC00000' } }, 'center', 1);
  if (m.draftMark) put(m.draftMark, { bold: true, color: { argb: 'FFC00000' } }, 'center', 1);
  put(m.title, { bold: true, size: 15, color: { argb: NAVY } }, 'center', 1);
  if (m.subtitle) put(m.subtitle, { italic: true }, 'center', 1);
  r++;
  // Nhãn thông tin chiếm đủ số cột đầu để không bị cắt chữ (cột STT thường rất hẹp)
  let labelSpan = 1;
  for (let acc = ws.getColumn(1).width ?? 8; acc < 18 && labelSpan < width - 1; labelSpan++) acc += ws.getColumn(labelSpan + 1).width ?? 8;
  for (const x of m.meta) {
    if (labelSpan > 1) ws.mergeCells(r, 1, r, labelSpan);
    ws.getCell(r, 1).value = x.label;
    ws.getCell(r, 1).font = { name: 'Arial', size: 10, bold: true };
    ws.mergeCells(r, labelSpan + 1, r, width);
    ws.getCell(r, labelSpan + 1).value = x.value;
    ws.getCell(r, labelSpan + 1).font = { name: 'Arial', size: 10 };
    ws.getCell(r, labelSpan + 1).alignment = { wrapText: true, vertical: 'top' };
    r++;
  }
  for (const line of m.intro ?? []) {
    r++;
    ws.mergeCells(r, 1, r, width);
    ws.getCell(r, 1).value = line;
    ws.getCell(r, 1).font = { name: 'Arial', size: 10, italic: true };
    ws.getCell(r, 1).alignment = { wrapText: true, vertical: 'top' };
  }
  return r + 1;
}

function writeTable(ws: ExcelJS.Worksheet, t: DocTable, startRow: number): number {
  let r = startRow;
  t.columns.forEach((c, i) => {
    const cell = ws.getCell(r, i + 1);
    cell.value = c.header;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = border;
  });
  ws.getRow(r).height = 30;
  const headerRow = r;
  r++;
  const labelCol = Math.max(1, t.columns.findIndex((c) => c.key === t.labelKey) + 1);
  for (const row of t.rows) writeRow(ws, t, row, r++, labelCol);
  return headerRow;
}

function writeRow(ws: ExcelJS.Worksheet, t: DocTable, row: DocRow, r: number, labelCol: number) {
  const values = row.values ?? {};
  t.columns.forEach((c, i) => {
    const cell = ws.getCell(r, i + 1);
    const isLabel = row.type !== 'item' && i + 1 === labelCol;
    cell.value = isLabel ? (row as { label: string }).label : cellValue(values[c.key], c.kind);
    if (!isLabel && c.kind && NUM_FMT[c.kind] && typeof cell.value === 'number') cell.numFmt = NUM_FMT[c.kind];
    cell.font = { name: 'Arial', size: 10, bold: row.type !== 'item' };
    cell.alignment = { vertical: 'top', wrapText: true, horizontal: isLabel ? 'left' : c.kind === 'center' ? 'center' : c.kind && c.kind !== 'text' ? 'right' : 'left' };
    cell.border = border;
    if (row.type === 'group') cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: row.level === 1 ? GROUP1 : GROUP2 } };
    if (row.type === 'subtotal') cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GROUP1 } };
  });
}

export async function renderXlsx(m: DocModel): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SATI AI Project Estimator';
  wb.created = new Date();
  m.tables.forEach((t, ti) => {
    const ws = wb.addWorksheet(t.title.slice(0, 31), {
      pageSetup: { paperSize: 9, orientation: m.orientation, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } },
      headerFooter: { oddFooter: `&L${m.footer}&R&P / &N`, oddHeader: m.confidential ? `&C&"Arial,Bold"${m.confidential}` : undefined },
    });
    t.columns.forEach((c, i) => (ws.getColumn(i + 1).width = c.width));
    const width = t.columns.length;
    let r = ti === 0 ? header(ws, wb, m, width) : (() => {
      ws.mergeCells(1, 1, 1, width);
      ws.getCell(1, 1).value = `${m.title} – ${t.title}`;
      ws.getCell(1, 1).font = { name: 'Arial', size: 13, bold: true, color: { argb: NAVY } };
      if (m.confidential) { ws.mergeCells(2, 1, 2, width); ws.getCell(2, 1).value = m.confidential; ws.getCell(2, 1).font = { name: 'Arial', bold: true, color: { argb: 'FFC00000' } }; }
      return 4;
    })();
    const headerRow = writeTable(ws, t, r);
    ws.views = [{ state: 'frozen', ySplit: headerRow }];
    ws.pageSetup.printTitlesRow = `${headerRow}:${headerRow}`;
    r = headerRow + t.rows.length + 1;
    if (ti === 0) {
      r++;
      const labelFrom = Math.max(1, width - 3);
      for (const tot of m.totals) {
        ws.mergeCells(r, 1, r, labelFrom);
        const l = ws.getCell(r, 1);
        l.value = tot.label;
        l.font = { name: 'Arial', size: 10, bold: !!tot.strong };
        l.alignment = { horizontal: 'right' };
        ws.mergeCells(r, labelFrom + 1, r, width);
        const v = ws.getCell(r, labelFrom + 1);
        const val = tot.kind === 'money' || tot.kind === 'pct' ? cellValue(tot.value.replace(/^-/, '-'), tot.kind) : tot.value;
        v.value = val;
        if (typeof val === 'number' && tot.kind) v.numFmt = NUM_FMT[tot.kind];
        v.font = { name: 'Arial', size: 10, bold: !!tot.strong };
        v.alignment = { horizontal: 'right' };
        r++;
      }
      if (m.amountInWords) {
        ws.mergeCells(r, 1, r, width);
        ws.getCell(r, 1).value = m.amountInWords;
        ws.getCell(r, 1).font = { name: 'Arial', size: 10, italic: true };
        r++;
      }
      for (const s of m.sections) {
        r++;
        ws.getCell(r, 1).value = s.heading;
        ws.getCell(r, 1).font = { name: 'Arial', size: 10, bold: true };
        r++;
        for (const line of s.lines) {
          ws.mergeCells(r, 1, r, width);
          const c = ws.getCell(r, 1);
          c.value = `• ${line}`;
          c.font = { name: 'Arial', size: 10 };
          c.alignment = { wrapText: true, vertical: 'top' };
          ws.getRow(r).height = Math.min(120, 14 * Math.ceil(line.length / 140));
          r++;
        }
      }
      if (m.closing?.length) r++;
      for (const line of m.closing ?? []) {
        r++;
        ws.mergeCells(r, 1, r, width);
        ws.getCell(r, 1).value = line;
        ws.getCell(r, 1).font = { name: 'Arial', size: 10, italic: true };
      }
      if (m.signatures.length) {
        r += 2;
        const span = Math.floor(width / m.signatures.length);
        m.signatures.forEach((s, i) => {
          const c1 = i * span + 1;
          const c2 = i === m.signatures.length - 1 ? width : c1 + span - 1;
          ws.mergeCells(r, c1, r, c2);
          ws.getCell(r, c1).value = s.title;
          ws.getCell(r, c1).font = { name: 'Arial', size: 10, bold: true };
          ws.getCell(r, c1).alignment = { horizontal: 'center' };
          ws.mergeCells(r + 1, c1, r + 1, c2);
          ws.getCell(r + 1, c1).value = s.subtitle ?? '(Ký, ghi rõ họ tên)';
          ws.getCell(r + 1, c1).font = { name: 'Arial', size: 9, italic: !s.subtitle, bold: !!s.subtitle };
          ws.getCell(r + 1, c1).alignment = { horizontal: 'center' };
          if (s.subtitle) {
            ws.mergeCells(r + 2, c1, r + 2, c2);
            ws.getCell(r + 2, c1).value = '(Ký, ghi rõ họ tên)';
            ws.getCell(r + 2, c1).font = { name: 'Arial', size: 9, italic: true };
            ws.getCell(r + 2, c1).alignment = { horizontal: 'center' };
          }
          if (s.name) {
            ws.mergeCells(r + 5, c1, r + 5, c2);
            ws.getCell(r + 5, c1).value = s.name;
            ws.getCell(r + 5, c1).font = { name: 'Arial', size: 10, bold: true };
            ws.getCell(r + 5, c1).alignment = { horizontal: 'center' };
          }
        });
      }
    }
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
