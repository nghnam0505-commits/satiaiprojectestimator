import { z } from 'zod';
import { BOQ_ITEM_TYPES } from './boq';

// ───────── Nhãn tiếng Việt ─────────
export const TAX_KINDS = { STANDARD: 'Có thuế suất', ZERO: 'Thuế suất 0%', EXEMPT: 'Không chịu thuế' } as const;
export const NORM_TYPES = {
  MATERIAL: 'Định mức vật tư', LABOR: 'Định mức nhân công', CONSUMABLE: 'Định mức vật tư phụ', WASTE: 'Định mức hao hụt', CONSTRUCTION: 'Định mức thi công',
} as const;
export const DIRECT_COST_CATEGORIES = {
  MACHINERY: 'Máy móc thi công', DIRECT_TRANSPORT: 'Vận chuyển trực tiếp', SUBCONTRACT: 'Thuê ngoài', OTHER_DIRECT: 'Chi phí trực tiếp khác',
} as const;
export const INDIRECT_COST_CATEGORIES = {
  SURVEY: 'Khảo sát', DESIGN: 'Thiết kế', PROJECT_MANAGEMENT: 'Quản lý dự án', SUPERVISION: 'Giám sát', TRAVEL: 'Đi lại', ACCOMMODATION: 'Lưu trú',
  SITE_OFFICE: 'Văn phòng công trường', SAFETY: 'Bảo hộ lao động', ACCEPTANCE: 'Nghiệm thu', WARRANTY: 'Bảo hành dự kiến', OTHER_INDIRECT: 'Chi phí gián tiếp khác',
} as const;
export const COST_CATEGORY_LABELS: Record<string, string> = { ...DIRECT_COST_CATEGORIES, ...INDIRECT_COST_CATEGORIES };
export const COST_RATE_BASES = { BOQ_DIRECT: 'Giá vốn BOQ', DIRECT_TOTAL: 'Tổng chi phí trực tiếp' } as const;
export const CONTINGENCY_BASES = { DIRECT: 'Chi phí trực tiếp', DIRECT_AND_INDIRECT: 'Trực tiếp + gián tiếp' } as const;
/** Nhóm chi phí trực tiếp từ BOQ theo loại dòng (Phần 7.1). */
export const DIRECT_COST_FROM_ITEM_TYPE: Record<string, string> = {
  MATERIAL: 'Vật tư chính', EQUIPMENT: 'Thiết bị', CONSUMABLE: 'Vật tư phụ', LABOR: 'Nhân công', SERVICE: 'Thuê ngoài / dịch vụ', WORK_PACKAGE: 'Gói công việc',
};

const optText = (max: number) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().max(max).optional());
const toNull = (v: unknown) => (v === '' || v === undefined ? null : typeof v === 'number' ? String(v) : v);
/** Tỷ lệ 0..1, tối đa 6 chữ số thập phân. */
export const rate01 = z.string().trim().regex(/^(0(\.\d{1,6})?|1(\.0{1,6})?)$/, 'Tỷ lệ là số thập phân từ 0 đến 1 (ví dụ 0.2 = 20%)');
/** Tỷ lệ 0..<1 (margin, dự phòng) */
const rateBelowOne = rate01.refine((v) => Number(v) < 1, 'Tỷ lệ phải nhỏ hơn 100%');
const nullableRate = z.preprocess(toNull, rate01.nullable());
const nullableRateBelowOne = z.preprocess(toNull, rateBelowOne.nullable());
const money = z.string().trim().regex(/^\d+$/, 'Số tiền là số nguyên không âm (đồng)');
const nullableMoney = z.preprocess(toNull, money.nullable());
const nullableUuid = z.preprocess(toNull, z.string().uuid().nullable());

export const taxRateSchema = z
  .object({
    code: z.string().trim().min(1, 'Nhập mã thuế suất').max(30).regex(/^[A-Za-z0-9_.-]+$/, 'Mã chỉ gồm chữ, số, _ . -'),
    name: z.string().trim().min(1, 'Nhập tên').max(150),
    kind: z.enum(['STANDARD', 'ZERO', 'EXEMPT']),
    rate: nullableRate,
    isActive: z.boolean().default(true),
    note: optText(1000),
  })
  .refine((d) => d.kind !== 'STANDARD' || (d.rate !== null && Number(d.rate) > 0), { message: 'Nhập thuế suất lớn hơn 0', path: ['rate'] })
  .transform((d) => ({ ...d, rate: d.kind === 'EXEMPT' ? null : d.kind === 'ZERO' ? '0' : d.rate }));
export type TaxRateInput = z.infer<typeof taxRateSchema>;

export const normSchema = z.object({
  code: z.string().trim().min(1, 'Nhập mã định mức').max(40),
  name: z.string().trim().min(1, 'Nhập tên định mức').max(255),
  normType: z.enum(Object.keys(NORM_TYPES) as [keyof typeof NORM_TYPES, ...(keyof typeof NORM_TYPES)[]]),
  value: z.string().trim().regex(/^\d+(\.\d{1,6})?$/, 'Giá trị định mức là số không âm, tối đa 6 chữ số thập phân').refine((v) => Number(v) > 0, 'Giá trị phải lớn hơn 0'),
  unit: z.string().trim().min(1, 'Nhập đơn vị kết quả').max(50),
  baseUnit: z.string().trim().min(1, 'Nhập đơn vị cơ sở').max(50),
  scope: optText(2000),
  referenceSource: optText(2000),
  note: optText(2000),
});
export type NormInput = z.infer<typeof normSchema>;
/** Đơn giá nhân công (Sprint 7): bắt buộc nguồn; đổi đơn giá = phiên bản mới, phải xác nhận mới dùng được trong BOQ. */
export const laborRateSchema = z.object({
  code: z.string().trim().min(1, 'Nhập mã đơn giá').max(40),
  name: z.string().trim().min(1, 'Nhập tên công việc / bậc thợ').max(255),
  trade: optText(150),
  unit: z.string().trim().min(1, 'Nhập đơn vị tính').max(50),
  rate: z.preprocess((v) => (typeof v === 'number' ? String(v) : v), z.string().trim().regex(/^\d+(\.\d{1,4})?$/, 'Đơn giá là số không âm (VND), tối đa 4 chữ số thập phân')),
  referenceSource: z.string().trim().min(3, 'Ghi nguồn đơn giá (hợp đồng tổ đội, bảng lương, báo giá thầu phụ…)').max(2000),
  effectiveFrom: z.preprocess((v) => (v === '' ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày dạng YYYY-MM-DD').refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), 'Ngày không có thật').nullable().optional()),
  scope: optText(2000),
  note: optText(2000),
});
export type LaborRateInput = z.infer<typeof laborRateSchema>;

export const normConfirmSchema = z.object({ confirmedBy: z.string().trim().min(2, 'Nhập tên người xác nhận').max(150) });

export const estimateSettingsSchema = z
  .object({
    expectedVersion: z.number().int(),
    targetMargin: nullableRateBelowOne,
    discountRate: nullableRate,
    discountAmount: nullableMoney,
    contingencyMode: z.enum(['NONE', 'AMOUNT', 'RATE']),
    contingencyRate: nullableRateBelowOne,
    contingencyAmount: nullableMoney,
    contingencyBase: z.preprocess(toNull, z.enum(['DIRECT', 'DIRECT_AND_INDIRECT']).nullable()),
    contingencyNote: z.preprocess(toNull, z.string().trim().max(2000).nullable()),
    note: z.preprocess(toNull, z.string().trim().max(2000).nullable()),
  })
  .refine((d) => d.contingencyMode !== 'RATE' || (d.contingencyRate !== null && d.contingencyBase !== null), { message: 'Nhập tỷ lệ và cơ sở tính dự phòng', path: ['contingencyRate'] })
  .refine((d) => d.contingencyMode !== 'AMOUNT' || d.contingencyAmount !== null, { message: 'Nhập số tiền dự phòng', path: ['contingencyAmount'] })
  .refine((d) => d.contingencyMode === 'NONE' || !!d.contingencyNote, { message: 'Ghi cơ sở/lý do dự phòng (tránh tính trùng hệ số đã có trong đơn giá)', path: ['contingencyNote'] });
export type EstimateSettingsInput = z.infer<typeof estimateSettingsSchema>;

const DIRECT_KEYS = Object.keys(DIRECT_COST_CATEGORIES);
export const projectCostSchema = z
  .object({
    kind: z.enum(['DIRECT', 'INDIRECT']),
    category: z.enum(Object.keys(COST_CATEGORY_LABELS) as [string, ...string[]]),
    name: z.string().trim().min(1, 'Nhập tên khoản chi phí').max(255),
    disciplineId: nullableUuid,
    mode: z.enum(['AMOUNT', 'RATE']),
    amount: nullableMoney,
    rate: nullableRate,
    base: z.preprocess(toNull, z.enum(['BOQ_DIRECT', 'DIRECT_TOTAL']).nullable()),
    note: optText(2000),
  })
  .refine((d) => (d.kind === 'DIRECT') === DIRECT_KEYS.includes(d.category), { message: 'Loại chi phí không khớp nhóm trực tiếp/gián tiếp', path: ['category'] })
  .refine((d) => d.mode !== 'AMOUNT' || d.amount !== null, { message: 'Nhập số tiền', path: ['amount'] })
  .refine((d) => d.mode !== 'RATE' || (d.rate !== null && d.base !== null), { message: 'Nhập tỷ lệ và cơ sở tính', path: ['rate'] })
  .refine((d) => !(d.kind === 'DIRECT' && d.base === 'DIRECT_TOTAL'), { message: 'Chi phí trực tiếp chỉ tính % trên giá vốn BOQ', path: ['base'] })
  .refine((d) => d.kind === 'DIRECT' || !d.disciplineId, { message: 'Chi phí gián tiếp phân bổ cho toàn dự án', path: ['disciplineId'] });
export type ProjectCostInput = z.infer<typeof projectCostSchema>;

export const marginRuleSchema = z.object({
  scope: z.enum(['DISCIPLINE', 'CATEGORY']),
  targetId: z.string().uuid(),
  /** null / '' = xóa quy tắc */
  margin: nullableRateBelowOne,
});
export const taxRuleSchema = z.object({
  scope: z.enum(['ITEM_TYPE', 'DISCIPLINE', 'CATEGORY']),
  targetKey: z.string().trim().min(1).max(60),
  taxRateId: nullableUuid,
}).refine((d) => d.scope !== 'ITEM_TYPE' || d.targetKey in BOQ_ITEM_TYPES, { message: 'Loại dòng không hợp lệ', path: ['targetKey'] });
export const lineOverrideSchema = z.object({
  boqItemId: z.string().uuid(),
  unitSellPrice: nullableMoney.optional(),
  taxRateId: nullableUuid.optional(),
  note: z.preprocess(toNull, z.string().trim().max(1000).nullable()).optional(),
});
export type LineOverrideInput = z.infer<typeof lineOverrideSchema>;
export const estimateRevisionSchema = z.object({ note: optText(1000) });
export const estimateApprovalSchema = z
  .object({ revisionNo: z.number().int().min(1), action: z.enum(['APPROVE', 'REJECT']), note: optText(1000) })
  .refine((d) => d.action !== 'REJECT' || !!d.note, { message: 'Ghi lý do không duyệt', path: ['note'] });

