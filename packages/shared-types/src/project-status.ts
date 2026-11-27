/**
 * Trạng thái dự án theo Phần 3.1 Master Prompt.
 * Giá trị (key) trùng với enum ProjectStatus trong prisma/schema.prisma.
 */
export const PROJECT_STATUSES = [
  'DRAFT',
  'INFORMATION_COMPLETED',
  'DOCUMENT_UPLOADED',
  'AI_ANALYSIS',
  'DESIGN_REVIEW',
  'BOQ_REVIEW',
  'COSTING',
  'ESTIMATING',
  'INTERNAL_APPROVAL',
  'QUOTATION_READY',
  'SUBMITTED',
  'AWARDED',
  'LOST',
  'COMPLETED',
  'ARCHIVED',
] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  DRAFT: 'Dự án mới',
  INFORMATION_COMPLETED: 'Đã nhập thông tin',
  DOCUMENT_UPLOADED: 'Đã tải hồ sơ',
  AI_ANALYSIS: 'Đang phân tích',
  DESIGN_REVIEW: 'Chờ duyệt phương án',
  BOQ_REVIEW: 'Chờ duyệt khối lượng',
  COSTING: 'Đang nhập giá vốn',
  ESTIMATING: 'Đang tính dự toán',
  INTERNAL_APPROVAL: 'Chờ duyệt nội bộ',
  QUOTATION_READY: 'Đã sẵn sàng báo giá',
  SUBMITTED: 'Đã gửi khách hàng',
  AWARDED: 'Đã trúng dự án',
  LOST: 'Không trúng dự án',
  COMPLETED: 'Hoàn thành',
  ARCHIVED: 'Lưu trữ',
};

/** Nhóm trạng thái dùng cho Dashboard (Module 01). */
export const STATUS_GROUPS = {
  /** Dự án đang thực hiện (chưa kết thúc, chưa lưu trữ). */
  active: [
    'DRAFT', 'INFORMATION_COMPLETED', 'DOCUMENT_UPLOADED', 'AI_ANALYSIS', 'DESIGN_REVIEW',
    'BOQ_REVIEW', 'COSTING', 'ESTIMATING', 'INTERNAL_APPROVAL', 'QUOTATION_READY', 'SUBMITTED', 'AWARDED',
  ] as ProjectStatus[],
  /** Dự án đang lập dự toán. */
  estimating: ['BOQ_REVIEW', 'COSTING', 'ESTIMATING'] as ProjectStatus[],
  /** Dự án chờ duyệt. */
  pendingApproval: ['DESIGN_REVIEW', 'BOQ_REVIEW', 'INTERNAL_APPROVAL'] as ProjectStatus[],
  /** Dự án đã gửi báo giá. */
  submitted: ['SUBMITTED'] as ProjectStatus[],
};

/**
 * Ma trận chuyển trạng thái hợp lệ.
 * - Cho phép tiến tới bước kế tiếp và quay lại bước trước để sửa.
 * - Mọi trạng thái đều có thể chuyển sang ARCHIVED.
 * - Từ ARCHIVED có thể khôi phục về DRAFT.
 */
export const PROJECT_STATUS_TRANSITIONS: Record<ProjectStatus, ProjectStatus[]> = {
  DRAFT: ['INFORMATION_COMPLETED', 'ARCHIVED'],
  INFORMATION_COMPLETED: ['DRAFT', 'DOCUMENT_UPLOADED', 'AI_ANALYSIS', 'ARCHIVED'],
  DOCUMENT_UPLOADED: ['INFORMATION_COMPLETED', 'AI_ANALYSIS', 'DESIGN_REVIEW', 'BOQ_REVIEW', 'ARCHIVED'],
  AI_ANALYSIS: ['DOCUMENT_UPLOADED', 'DESIGN_REVIEW', 'ARCHIVED'],
  DESIGN_REVIEW: ['AI_ANALYSIS', 'BOQ_REVIEW', 'ARCHIVED'],
  BOQ_REVIEW: ['DESIGN_REVIEW', 'COSTING', 'ARCHIVED'],
  COSTING: ['BOQ_REVIEW', 'ESTIMATING', 'ARCHIVED'],
  ESTIMATING: ['COSTING', 'INTERNAL_APPROVAL', 'ARCHIVED'],
  INTERNAL_APPROVAL: ['ESTIMATING', 'QUOTATION_READY', 'ARCHIVED'],
  QUOTATION_READY: ['INTERNAL_APPROVAL', 'SUBMITTED', 'ARCHIVED'],
  SUBMITTED: ['QUOTATION_READY', 'AWARDED', 'LOST', 'ARCHIVED'],
  AWARDED: ['COMPLETED', 'ARCHIVED'],
  LOST: ['ARCHIVED'],
  COMPLETED: ['ARCHIVED'],
  ARCHIVED: ['DRAFT'],
};

export function canTransition(from: ProjectStatus, to: ProjectStatus): boolean {
  return PROJECT_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}
