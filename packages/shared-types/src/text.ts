/** Chuẩn hóa tiếng Việt để so khớp: bỏ dấu, đ→d, chữ thường, gộp khoảng trắng. */
export function normalizeVi(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Mã đơn vị tính: "Hệ thống" → "he_thong", "m2" → "m2". */
export function unitCode(name: string): string {
  return normalizeVi(name).replace(/ /g, '_');
}

/** Tách STT dạng "5.1" → cha "5". Trả null nếu không có cấp cha. */
export function parentLineNo(lineNo: string | null | undefined): string | null {
  if (!lineNo) return null;
  const s = String(lineNo).trim();
  const idx = s.lastIndexOf('.');
  return idx > 0 ? s.slice(0, idx) : null;
}
