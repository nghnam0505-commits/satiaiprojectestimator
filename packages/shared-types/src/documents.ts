/** Định dạng file được phép đính kèm vào dự án (Module 02). */
export const ALLOWED_DOCUMENT_EXTENSIONS = [
  'pdf', 'xlsx', 'xls', 'csv', 'dwg', 'dxf', 'jpg', 'jpeg', 'png', 'docx',
] as const;
export type DocumentExtension = (typeof ALLOWED_DOCUMENT_EXTENSIONS)[number];

export const DOCUMENT_CATEGORIES = [
  'CUSTOMER_REQUEST', 'DRAWING', 'BOQ', 'QUOTATION', 'SPECIFICATION', 'PHOTO', 'CONTRACT', 'OTHER',
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  CUSTOMER_REQUEST: 'Yêu cầu khách hàng',
  DRAWING: 'Bản vẽ',
  BOQ: 'Bảng khối lượng (BOQ)',
  QUOTATION: 'Báo giá',
  SPECIFICATION: 'Thông số kỹ thuật',
  PHOTO: 'Hình ảnh hiện trạng',
  CONTRACT: 'Hợp đồng',
  OTHER: 'Khác',
};

/** Dung lượng tối đa mỗi file (MB) – có thể cấu hình lại qua biến môi trường ở backend. */
export const DEFAULT_MAX_UPLOAD_MB = 100;

export function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx + 1).toLowerCase() : '';
}

export function isAllowedDocument(fileName: string): boolean {
  return (ALLOWED_DOCUMENT_EXTENSIONS as readonly string[]).includes(getExtension(fileName));
}
