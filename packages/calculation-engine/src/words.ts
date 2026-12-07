/**
 * Đọc số tiền VND bằng chữ tiếng Việt (dùng cho dòng “Bằng chữ” trên báo giá).
 * Nhận chuỗi số nguyên không âm (đồng) để không mất chính xác; dùng BigInt.
 */
const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

function readTriple(n: number, full: boolean): string {
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const u = n % 10;
  const out: string[] = [];
  if (full || h > 0) out.push(`${DIGITS[h]} trăm`);
  if (t === 0) {
    if (u > 0 && (full || h > 0)) out.push('linh');
  } else if (t === 1) out.push('mười');
  else out.push(`${DIGITS[t]} mươi`);
  if (u > 0) {
    if (u === 1 && t > 1) out.push('mốt');
    else if (u === 5 && t > 0) out.push('lăm');
    else out.push(DIGITS[u]);
  }
  return out.join(' ');
}

/** Đọc số < 1 tỷ. `full` = không phải nhóm đứng đầu (phải đọc “không trăm”, “linh”). */
function readBelowBillion(n: number, full: boolean): string {
  const units = ['', 'nghìn', 'triệu'];
  const groups = [n % 1000, Math.floor(n / 1000) % 1000, Math.floor(n / 1_000_000)];
  const parts: string[] = [];
  let started = false;
  for (let i = 2; i >= 0; i--) {
    const g = groups[i];
    if (g === 0) continue;
    parts.push(`${readTriple(g, started || full)}${units[i] ? ` ${units[i]}` : ''}`);
    started = true;
  }
  return parts.join(' ');
}

function readBig(n: bigint, full: boolean): string {
  const BILLION = 1_000_000_000n;
  if (n < BILLION) return readBelowBillion(Number(n), full);
  const high = n / BILLION;
  const low = n % BILLION;
  const head = `${readBig(high, full)} tỷ`;
  return low === 0n ? head : `${head} ${readBelowBillion(Number(low), true)}`;
}

export function vndInWords(amount: string): string {
  const s = amount.trim();
  if (!/^-?\d+$/.test(s)) throw new Error(`Số tiền không hợp lệ: ${amount}`);
  const neg = s.startsWith('-');
  const n = BigInt(neg ? s.slice(1) : s);
  const body = n === 0n ? 'không' : readBig(n, false);
  const text = `${neg ? 'âm ' : ''}${body} đồng`.replace(/\s+/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
