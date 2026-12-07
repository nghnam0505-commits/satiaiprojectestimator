import { parseQty, parseVndInput } from './format';

/** Thứ tự cột khi dán từ Excel vào BOQ. */
export const PASTE_COLUMNS = ['name', 'unitName', 'quantity', 'unitCost', 'brand', 'model', 'origin', 'note'] as const;
export const PASTE_COLUMN_LABELS: Record<(typeof PASTE_COLUMNS)[number], string> = {
  name: 'Tên hạng mục', unitName: 'ĐVT', quantity: 'Khối lượng', unitCost: 'Đơn giá vốn', brand: 'Hãng', model: 'Model', origin: 'Xuất xứ', note: 'Ghi chú',
};
export type PasteRow = Record<(typeof PASTE_COLUMNS)[number], string>;

const NUM = /^-?\d+(\.\d+)?$/;
const HEADER = /^(t[eê]n|n[oộ]i dung|m[oô] t[aả]|h[aạ]ng m[uụ]c|description)/i;

/**
 * Đọc dữ liệu dán từ Excel (TSV). Bỏ dòng trống và dòng tiêu đề.
 * Không đoán số: ô số không hợp lệ (vd. "#REF!") báo lỗi, không bao giờ biến thành 0.
 */
export function parseBoqPaste(text: string): { rows: PasteRow[]; errors: string[] } {
  const rows: PasteRow[] = [];
  const errors: string[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  lines.forEach((line, idx) => {
    if (!line.trim()) return;
    const cells = line.split('\t').map((c) => c.trim());
    if (idx === 0 && HEADER.test(cells[0] ?? '')) return;
    const row = Object.fromEntries(PASTE_COLUMNS.map((k, i) => [k, cells[i] ?? ''])) as PasteRow;
    if (!row.name) {
      errors.push(`Dòng ${idx + 1}: thiếu tên hạng mục`);
      return;
    }
    if (row.quantity) {
      const q = parseQty(row.quantity);
      if (!NUM.test(q) || q.startsWith('-')) errors.push(`Dòng ${idx + 1}: khối lượng "${row.quantity}" không hợp lệ`);
      row.quantity = q;
    }
    if (row.unitCost) {
      const c = parseVndInput(row.unitCost);
      if (!NUM.test(c) || c.startsWith('-')) errors.push(`Dòng ${idx + 1}: đơn giá "${row.unitCost}" không hợp lệ`);
      row.unitCost = c;
    }
    rows.push(row);
  });
  if (rows.length > 500) errors.push('Tối đa 500 dòng mỗi lần dán');
  return { rows, errors };
}

/** Sao chép các dòng ra TSV để dán vào Excel (số dạng 1234.5 để Excel hiểu đúng). */
export function boqRowsToTsv(items: { code: string; name: string; unitName: string | null; quantity: string | null; unitCost: string | null; costAmount: string | null; brand: string | null; model: string | null; origin: string | null; note: string | null }[]): string {
  const head = ['Mã', 'Tên hạng mục', 'ĐVT', 'Khối lượng', 'Đơn giá vốn', 'Thành tiền vốn', 'Hãng', 'Model', 'Xuất xứ', 'Ghi chú'];
  const clean = (v: string | null) => (v ?? '').replace(/[\t\n\r]+/g, ' ');
  return [head, ...items.map((i) => [i.code, i.name, i.unitName, i.quantity, i.unitCost, i.costAmount, i.brand, i.model, i.origin, i.note].map(clean))]
    .map((r) => r.join('\t'))
    .join('\n');
}
