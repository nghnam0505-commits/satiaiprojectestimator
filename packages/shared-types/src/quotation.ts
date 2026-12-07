import { z } from 'zod';

const toNull = (v: unknown) => (v === '' || v === undefined ? null : v);
const optLongText = (max: number) => z.preprocess(toNull, z.string().trim().max(max).nullable());

// ───────── Thông tin doanh nghiệp (dùng cho đầu trang hồ sơ xuất) ─────────
export const companySettingsSchema = z.object({
  name: z.string().trim().min(2, 'Nhập tên công ty').max(255),
  shortName: optLongText(100),
  address: optLongText(500),
  taxCode: z.preprocess(toNull, z.string().trim().regex(/^[0-9-]{10,14}$/, 'Mã số thuế gồm 10–14 chữ số (có thể có dấu -)').nullable()),
  phone: optLongText(50),
  email: z.preprocess(toNull, z.string().trim().email('Email không hợp lệ').nullable()),
  website: optLongText(255),
  bankAccount: optLongText(100),
  bankName: optLongText(255),
  representative: optLongText(150),
  representativeTitle: optLongText(150),
});
export type CompanySettings = z.infer<typeof companySettingsSchema>;

// ───────── Báo giá khách hàng ─────────
export const QUOTATION_STATUS = { DRAFT: 'Nháp', ISSUED: 'Đã phát hành', CANCELLED: 'Đã hủy' } as const;
export const EXPORT_DOC_TYPES = { BOQ: 'BOQ chi tiết', INTERNAL_ESTIMATE: 'Dự toán nội bộ', QUOTATION: 'Báo giá khách hàng', TECHNICAL_PROPOSAL: 'Thuyết minh kỹ thuật', CONSTRUCTION_PLAN: 'Kế hoạch thi công' } as const;
export const EXPORT_FORMATS = ['XLSX', 'DOCX', 'PDF'] as const;
export type ExportFormatCode = (typeof EXPORT_FORMATS)[number];

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày dạng YYYY-MM-DD')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00.000Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'Ngày không hợp lệ');

export const quotationCreateSchema = z.object({
  projectId: z.string().uuid(),
  /** Phiên bản dự toán đã duyệt nội bộ */
  estimateRevisionNo: z.number().int().min(1),
  title: z.preprocess(toNull, z.string().trim().max(255).nullable()).optional(),
});

export const quotationUpdateSchema = z.object({
  expectedVersion: z.number().int(),
  title: z.string().trim().min(1, 'Nhập tiêu đề báo giá').max(255),
  recipientName: optLongText(255),
  recipientAddress: optLongText(500),
  attentionTo: optLongText(255),
  quoteDate: isoDate,
  validityDays: z.preprocess((v) => (v === '' || v === null || v === undefined ? null : Number(v)), z.number().int().min(1, 'Hiệu lực tối thiểu 1 ngày').max(365).nullable()),
  paymentTerms: optLongText(4000),
  deliveryTerms: optLongText(4000),
  warrantyTerms: optLongText(4000),
  otherTerms: optLongText(4000),
  note: optLongText(4000),
});
export type QuotationUpdateInput = z.infer<typeof quotationUpdateSchema>;

export const quotationIssueSchema = z.object({ expectedVersion: z.number().int(), note: z.preprocess(toNull, z.string().trim().max(1000).nullable()).optional() });
export const quotationCancelSchema = z.object({ reason: z.string().trim().min(3, 'Ghi lý do hủy').max(1000) });
export const quotationSyncSchema = z.object({ expectedVersion: z.number().int(), estimateRevisionNo: z.number().int().min(1) });

export const exportRequestSchema = z.object({
  format: z.enum(EXPORT_FORMATS),
  /** Dự toán nội bộ: số phiên bản; báo giá: số bản phát hành (bỏ trống = bản nháp hiện tại) */
  revisionNo: z.number().int().min(1).optional(),
});
export type ExportRequest = z.infer<typeof exportRequestSchema>;
