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
