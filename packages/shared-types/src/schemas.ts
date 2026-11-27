import { z } from 'zod';
import { PROJECT_STATUSES } from './project-status';
import { DOCUMENT_CATEGORIES } from './documents';

/**
 * Schema dùng chung frontend (React Hook Form) và backend (ZodValidationPipe).
 * Số tiền nhận dạng chuỗi số thập phân để tránh sai số floating-point.
 */
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().max(max).optional());

export const decimalString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,4})?$/, 'Giá trị phải là số không âm, tối đa 4 chữ số thập phân');

const optionalDecimal = z.preprocess(
  (v) => (v === '' || v === null ? undefined : typeof v === 'number' ? String(v) : v),
  decimalString.optional(),
);
const optionalInt = (max: number) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
    z.number({ invalid_type_error: 'Phải là số nguyên' }).int('Phải là số nguyên').min(0, 'Không được âm').max(max).optional(),
  );
const optionalDate = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Ngày không hợp lệ (YYYY-MM-DD)').optional(),
);

export const contactSchema = z.object({
  fullName: z.string().trim().min(1, 'Nhập họ tên người liên hệ').max(150),
  position: optionalText(100),
  phone: optionalText(30),
  email: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().email('Email không hợp lệ').max(150).optional()),
  isPrimary: z.boolean().optional(),
  note: optionalText(1000),
});
export type ContactInput = z.infer<typeof contactSchema>;

export const customerSchema = z.object({
  name: z.string().trim().min(1, 'Nhập tên khách hàng').max(255),
  customerType: z.enum(['COMPANY', 'GOVERNMENT', 'INDIVIDUAL', 'OTHER']).default('COMPANY'),
  taxCode: optionalText(20),
  address: optionalText(500),
  phone: optionalText(30),
  email: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().email('Email không hợp lệ').max(150).optional()),
  note: optionalText(2000),
});
export type CustomerInput = z.infer<typeof customerSchema>;
export const customerUpdateSchema = customerSchema.partial();

export const projectBaseSchema = z.object({
    name: z.string().trim().min(1, 'Nhập tên dự án').max(255),
    customerId: z.preprocess((v) => (v === '' ? undefined : v), z.string().uuid('Khách hàng không hợp lệ').optional()),
    contactId: z.preprocess((v) => (v === '' ? undefined : v), z.string().uuid('Người liên hệ không hợp lệ').optional()),
    location: optionalText(255),
    siteAddress: optionalText(500),
    projectType: optionalText(100),
    projectGroup: optionalText(100),
    areaM2: optionalDecimal,
    floors: optionalInt(500),
    headcount: optionalInt(100000),
    durationDays: optionalInt(10000),
    budgetVnd: optionalDecimal,
    startDate: optionalDate,
    expectedEndDate: optionalDate,
    managerName: optionalText(150),
    scopeOfWork: optionalText(10000),
    note: optionalText(10000),
  });

const endAfterStart = (d: { startDate?: string; expectedEndDate?: string }) =>
  !d.startDate || !d.expectedEndDate || d.expectedEndDate >= d.startDate;
const endAfterStartIssue = {
  message: 'Ngày kết thúc dự kiến phải sau hoặc bằng ngày bắt đầu',
  path: ['expectedEndDate'],
};

export const projectSchema = projectBaseSchema.refine(endAfterStart, endAfterStartIssue);
/** Cập nhật một phần; khi gửi cả hai ngày thì vẫn kiểm tra thứ tự, backend kiểm tra lại với dữ liệu đã lưu. */
export const projectUpdateSchema = projectBaseSchema.partial().refine(endAfterStart, endAfterStartIssue);
export type ProjectUpdateInput = z.infer<typeof projectUpdateSchema>;
export type ProjectInput = z.infer<typeof projectSchema>;

export const projectStatusChangeSchema = z.object({
  status: z.enum(PROJECT_STATUSES),
  note: optionalText(1000),
});
export type ProjectStatusChangeInput = z.infer<typeof projectStatusChangeSchema>;

export const documentUploadMetaSchema = z.object({
  category: z.enum(DOCUMENT_CATEGORIES).default('OTHER'),
  description: optionalText(1000),
  isConfidential: z.preprocess((v) => v === true || v === 'true', z.boolean()).default(false),
});
export type DocumentUploadMeta = z.infer<typeof documentUploadMetaSchema>;

export const projectListQuerySchema = z.object({
  search: optionalText(200),
  status: z.preprocess((v) => (v === '' ? undefined : v), z.enum(PROJECT_STATUSES).optional()),
  customerId: z.preprocess((v) => (v === '' ? undefined : v), z.string().uuid().optional()),
  projectGroup: optionalText(100),
  managerName: optionalText(150),
  from: optionalDate,
  to: optionalDate,
  includeArchived: z.preprocess((v) => v === true || v === 'true', z.boolean()).default(false),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
});
export type ProjectListQuery = z.infer<typeof projectListQuerySchema>;
