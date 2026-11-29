/**
 * Định dạng hiển thị (vi-VN). Chỉ dùng để HIỂN THỊ – mọi phép tính tiền thực hiện ở backend bằng Decimal.
 * Số tiền nhận vào dạng chuỗi để không mất chính xác với số lớn.
 */
export function formatVnd(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const [intPart, frac] = value.split('.');
  const neg = intPart.startsWith('-');
  const digits = neg ? intPart.slice(1) : intPart;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const fracTrim = frac?.replace(/0+$/, '');
  return `${neg ? '-' : ''}${grouped}${fracTrim ? `,${fracTrim}` : ''} ₫`;
}

export function formatNumber(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const s = String(value);
  const [i, f] = s.split('.');
  const grouped = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const ft = f?.replace(/0+$/, '');
  return ft ? `${grouped},${ft}` : grouped;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('vi-VN', { timeZone: value.length <= 10 || value.endsWith('T00:00:00.000Z') ? 'UTC' : 'Asia/Ho_Chi_Minh' });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

export function formatBytes(value: string | number): string {
  const n = Number(value);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Chuẩn hóa chuỗi nhập tiền "1.500.000" → "1500000" (dấu chấm phân nhóm, dấu phẩy thập phân). */
export function parseVndInput(input: string): string {
  const s = input.trim().replace(/\s|₫/g, '');
  if (!s) return '';
  return s.replace(/\./g, '').replace(',', '.');
}

/** "8" → "0.08", "8,5" → "0.085" (phần trăm → tỷ lệ, xử lý bằng chuỗi để không sai số). */
export function percentToRate(input: string): string {
  const s = input.trim().replace(',', '.').replace('%', '');
  if (!/^\d+(\.\d+)?$/.test(s)) return '';
  const [i, f = ''] = s.split('.');
  const padded = i.padStart(3, '0');
  const rate = `${padded.slice(0, -2).replace(/^0+(?=\d)/, '')}.${padded.slice(-2)}${f}`;
  return rate.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

/** "0.08" → "8", "0.085" → "8,5" (tỷ lệ → phần trăm để hiển thị). */
export function rateToPercent(rate: string | null | undefined): string {
  if (!rate) return '';
  const [i, f = ''] = rate.split('.');
  const fp = f.padEnd(2, '0');
  const int = `${i}${fp.slice(0, 2)}`.replace(/^0+(?=\d)/, '');
  const frac = fp.slice(2).replace(/0+$/, '');
  return frac ? `${int},${frac}` : int;
}

/**
 * Khối lượng nhập tay: "1.234,5" (kiểu Việt Nam) → "1234.5"; "3.5" / "1.10" (một dấu chấm, không phải nhóm nghìn) giữ nguyên.
 * "1.100" được hiểu là một nghìn một trăm (nhóm nghìn) – giao diện luôn hiển thị lại số đã hiểu để người dùng kiểm tra.
 */
export function parseQty(input: string): string {
  const s = input.trim().replace(/\s/g, '');
  if (!s) return '';
  if (/^\d+(\.\d+)?$/.test(s) && !/^\d{1,3}(\.\d{3})+$/.test(s)) return s;
  return parseVndInput(s);
}
