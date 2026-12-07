/**
 * Mô hình tài liệu trung gian: builder dựng nội dung (đã chốt số liệu, dạng chuỗi Decimal),
 * renderer XLSX / DOCX / PDF chỉ trình bày – KHÔNG tính toán lại tiền.
 */
export type ColumnKind = 'text' | 'money' | 'qty' | 'pct' | 'center';

export interface DocColumn {
  key: string;
  header: string;
  /** Độ rộng tương đối (≈ số ký tự Excel) */
  width: number;
  kind?: ColumnKind;
}

export type DocRow =
  | { type: 'group'; level: 1 | 2; label: string; values?: Record<string, string | null> }
  | { type: 'item'; values: Record<string, string | null> }
  | { type: 'subtotal'; label: string; values: Record<string, string | null> };

export interface DocTable {
  /** Tên sheet (XLSX) / tiêu đề mục (DOCX, PDF) */
  title: string;
  columns: DocColumn[];
  rows: DocRow[];
  /** Cột dùng để ghi nhãn của dòng nhóm / tổng nhóm */
  labelKey: string;
}

export interface DocTotal {
  label: string;
  value: string;
  kind?: 'money' | 'pct' | 'text';
  strong?: boolean;
}

export interface CompanyHeader {
  name: string;
  address?: string | null;
  taxCode?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  bankAccount?: string | null;
  bankName?: string | null;
  representative?: string | null;
  representativeTitle?: string | null;
}

export interface DocModel {
  title: string;
  /** Dòng phụ dưới tiêu đề */
  subtitle?: string;
  /** Nhãn bảo mật in ở đầu mỗi trang (dự toán nội bộ, BOQ giá vốn) */
  confidential?: string;
  /** Dấu “BẢN NHÁP” khi chưa phát hành */
  draftMark?: string;
  orientation: 'portrait' | 'landscape';
  company: CompanyHeader | null;
  logo: { data: Buffer; ext: 'png' | 'jpeg' } | null;
  meta: { label: string; value: string }[];
  /** Đoạn mở đầu (sau thông tin chung, trước bảng) */
  intro?: string[];
  tables: DocTable[];
  /** Bảng tổng cộng sau bảng đầu tiên */
  totals: DocTotal[];
  amountInWords?: string;
  sections: { heading: string; lines: string[] }[];
  /** Câu kết (trước phần ký) */
  closing?: string[];
  /** Ô ký: tiêu đề (IN HOA), dòng phụ (chức vụ), họ tên */
  signatures: { title: string; subtitle?: string | null; name?: string | null }[];
  footer: string;
}

// ───────── Định dạng hiển thị (vi-VN) – xử lý trên chuỗi để không sai số ─────────
const group3 = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function fmtMoney(v: string | null | undefined): string {
  if (v === null || v === undefined || v === '') return '';
  const neg = v.startsWith('-');
  const [i] = (neg ? v.slice(1) : v).split('.');
  return `${neg ? '-' : ''}${group3(i)}`;
}

export function fmtQty(v: string | null | undefined): string {
  if (v === null || v === undefined || v === '') return '';
  const [i, f] = v.split('.');
  const ft = f?.replace(/0+$/, '');
  return ft ? `${group3(i)},${ft}` : group3(i);
}

/** "0.2" → "20%", "0.156819" → "15,6819%" */
export function fmtPct(v: string | null | undefined): string {
  if (v === null || v === undefined || v === '') return '';
  const neg = v.startsWith('-');
  const [i, f = ''] = (neg ? v.slice(1) : v).split('.');
  const fp = f.padEnd(2, '0');
  const int = `${i}${fp.slice(0, 2)}`.replace(/^0+(?=\d)/, '');
  const frac = fp.slice(2).replace(/0+$/, '');
  return `${neg ? '-' : ''}${int}${frac ? `,${frac}` : ''}%`;
}

export function formatCell(v: string | null | undefined, kind: ColumnKind | DocTotal['kind'] = 'text'): string {
  if (kind === 'money') return fmtMoney(v);
  if (kind === 'qty') return fmtQty(v);
  if (kind === 'pct') return fmtPct(v);
  return v ?? '';
}

export function roman(n: number): string {
  const map: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  for (const [v, s] of map) while (n >= v) { out += s; n -= v; }
  return out;
}

export function vnDate(d: Date | string): string {
  const x = typeof d === 'string' ? new Date(d) : d;
  return x.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' });
}
export function vnDateTime(d: Date | string): string {
  const x = typeof d === 'string' ? new Date(d) : d;
  return x.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

/** Tất cả chuỗi văn bản của tài liệu – dùng cho kiểm thử “không lộ giá vốn”. */
export function docText(m: DocModel): string {
  const parts: string[] = [m.title, m.subtitle ?? '', ...m.meta.flatMap((x) => [x.label, x.value]), ...(m.intro ?? [])];
  for (const t of m.tables) {
    parts.push(t.title, ...t.columns.map((c) => c.header));
    for (const r of t.rows) parts.push('label' in r ? r.label : '', ...Object.values(r.values ?? {}).map((v) => v ?? ''));
  }
  parts.push(...m.totals.flatMap((t) => [t.label, t.value]), m.amountInWords ?? '', ...m.sections.flatMap((s) => [s.heading, ...s.lines]), ...(m.closing ?? []), ...m.signatures.flatMap((s) => [s.title, s.subtitle ?? '', s.name ?? '']));
  return parts.join('\n');
}
