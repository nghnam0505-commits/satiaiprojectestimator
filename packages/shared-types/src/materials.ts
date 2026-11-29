import { z } from 'zod';
import { decimalString } from './schemas';

/** Bộ môn (Phần 2.1). Danh sách mở rộng được. */
export const DISCIPLINES = {
  INTERIOR: 'Xây dựng và nội thất',
  ELECTRICAL: 'Hệ thống điện',
  NETWORK_IT: 'Hạ tầng mạng và CNTT',
  MEP_ELV: 'Hệ thống M&E và ELV',
  EQUIPMENT: 'Cung cấp thiết bị',
  LABOR: 'Nhân công',
  OTHER: 'Khác',
} as const;
export type DisciplineCode = keyof typeof DISCIPLINES;

export const COST_BASES = ['EX_VAT', 'INC_VAT', 'DELIVERED_SITE', 'WAREHOUSE', 'WITH_SHIPPING'] as const;
export type CostBasisCode = (typeof COST_BASES)[number];
export const COST_BASIS_LABELS: Record<CostBasisCode, string> = {
  EX_VAT: 'Giá mua chưa VAT',
  INC_VAT: 'Giá mua đã VAT (VAT đầu vào không khấu trừ)',
  DELIVERED_SITE: 'Giá giao đến công trình (đã gồm vận chuyển)',
  WAREHOUSE: 'Giá nhập kho (chưa VAT + vận chuyển về kho)',
  WITH_SHIPPING: 'Giá mua kèm vận chuyển (chưa VAT + vận chuyển)',
};

export const PRICE_TYPE_LABELS = {
  PURCHASE: 'Giá nhập (giá vốn)',
  MARKET_REFERENCE: 'Giá thị trường (tham khảo)',
  AWARDED_BID_REFERENCE: 'Giá đã thầu (tham khảo)',
  SELLING_REFERENCE: 'Giá bán (tham khảo)',
} as const;

const optText = (max: number) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().max(max).optional());
const optUuid = z.preprocess((v) => (v === '' || v === null ? undefined : v), z.string().uuid().optional());
const optInt = (max: number) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
    z.number({ invalid_type_error: 'Phải là số nguyên' }).int().min(0).max(max).optional(),
  );
const optDecimal = z.preprocess((v) => (v === '' || v === null ? undefined : typeof v === 'number' ? String(v) : v), decimalString.optional());
const rateString = z
  .string()
  .trim()
  .regex(/^(0(\.\d{1,6})?|1(\.0{1,6})?)$/, 'Tỷ lệ là số thập phân từ 0 đến 1 (ví dụ 0.08 = 8%)');
const optDate = z.preprocess((v) => (v === '' || v === null ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Ngày không hợp lệ').optional());

export const unitSchema = z.object({ name: z.string().trim().min(1, 'Nhập tên đơn vị').max(50) });

export const materialCategorySchema = z.object({
  code: z.string().trim().min(1, 'Nhập mã nhóm').max(30).regex(/^[A-Za-z0-9_.-]+$/, 'Mã chỉ gồm chữ không dấu, số, _ . -'),
  name: z.string().trim().min(1, 'Nhập tên nhóm').max(150),
  parentId: optUuid,
  disciplineCode: optText(30),
});
export type MaterialCategoryInput = z.infer<typeof materialCategorySchema>;

export const materialSchema = z.object({
  code: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().max(50).regex(/^[A-Za-z0-9_.\-/]+$/, 'Mã vật tư chỉ gồm chữ không dấu, số và _ . - /').optional(),
  ),
  name: z.string().trim().min(1, 'Nhập tên vật tư').max(500),
  categoryId: optUuid,
  disciplineCode: optText(30),
  brand: optText(100),
  model: optText(150),
  specification: optText(5000),
  origin: optText(100),
  unitId: z.string({ required_error: 'Chọn đơn vị tính' }).uuid('Chọn đơn vị tính'),
  description: optText(5000),
  isActive: z.boolean().default(true),
});
export type MaterialInput = z.infer<typeof materialSchema>;

export const supplierSchema = z.object({
  name: z.string().trim().min(1, 'Nhập tên nhà cung cấp').max(255),
  taxCode: optText(20),
  address: optText(500),
  phone: optText(30),
  email: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().email('Email không hợp lệ').max(150).optional()),
  contactName: optText(150),
  paymentTerms: optText(500),
  deliveryTerms: optText(500),
  warrantyTerms: optText(500),
  note: optText(2000),
  isActive: z.boolean().default(true),
});
export type SupplierInput = z.infer<typeof supplierSchema>;

export const supplierQuoteSchema = z
  .object({
    materialId: z.string().uuid('Chọn vật tư'),
    supplierId: optUuid,
    unitId: optUuid,
    quoteDate: z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Nhập ngày báo giá'),
    validUntil: optDate,
    purchasePrice: decimalString,
    priceIncludesVat: z.boolean(),
    vatRate: z.preprocess((v) => (v === '' || v === null ? undefined : typeof v === 'number' ? String(v) : v), rateString.optional()),
    discountMode: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.enum(['RATE', 'AMOUNT']).optional()),
    discountValue: optDecimal,
    shippingPerUnit: optDecimal,
    shippingIncludedInPrice: z.boolean().default(false),
    costBasis: z.enum(COST_BASES),
    leadTimeDays: optInt(3650),
    paymentTerms: optText(500),
    warrantyMonths: optInt(600),
    quotedBrand: optText(100),
    quotedModel: optText(150),
    quotedOrigin: optText(100),
    documentVersionId: optUuid,
    note: optText(2000),
  })
  .refine((d) => !d.validUntil || d.validUntil >= d.quoteDate, { message: 'Hạn báo giá phải sau ngày báo giá', path: ['validUntil'] })
  .refine((d) => !d.discountMode || d.discountValue !== undefined, { message: 'Nhập giá trị chiết khấu', path: ['discountValue'] });
export type SupplierQuoteInput = z.infer<typeof supplierQuoteSchema>;

export const priceReferenceSchema = z.object({
  priceType: z.enum(['MARKET_REFERENCE', 'AWARDED_BID_REFERENCE', 'SELLING_REFERENCE']),
  unitPrice: decimalString,
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Nhập ngày'),
  source: z.string().trim().min(1, 'Nhập nguồn giá (link, tên hồ sơ thầu...)').max(500),
  note: optText(1000),
});
export type PriceReferenceInput = z.infer<typeof priceReferenceSchema>;

/** Vai trò cột khi mapping Excel (Phần 18.1). */
export const IMPORT_COLUMN_ROLES = {
  ignore: 'Bỏ qua',
  line_no: 'STT',
  material_code: 'Mã vật tư',
  description: 'Mô tả / Tên hạng mục',
  origin: 'Xuất xứ',
  brand: 'Thương hiệu',
  model: 'Model',
  unit: 'Đơn vị tính',
  quantity: 'Số lượng',
  selling_unit_price: 'Đơn giá BÁN',
  selling_amount: 'Thành tiền BÁN',
  purchase_unit_price: 'Đơn giá NHẬP (giá vốn)',
  purchase_amount: 'Thành tiền NHẬP',
  market_unit_price: 'Đơn giá THỊ TRƯỜNG (tham khảo)',
  awarded_unit_price: 'Đơn giá ĐÃ THẦU (tham khảo)',
  note: 'Ghi chú / Tham chiếu giá',
} as const;
export type ImportColumnRole = keyof typeof IMPORT_COLUMN_ROLES;
const ROLE_KEYS = Object.keys(IMPORT_COLUMN_ROLES) as [ImportColumnRole, ...ImportColumnRole[]];

export const importCreateSchema = z.object({
  projectId: z.string().uuid(),
  documentId: z.string().uuid(),
  versionNo: z.coerce.number().int().min(1),
  sheetName: z.string().min(1),
  headerRow: z.coerce.number().int().min(1),
  dataStartRow: z.coerce.number().int().min(1),
  dataEndRow: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().int().min(1).optional()),
  columnMapping: z.record(z.string().regex(/^[A-Z]{1,3}$/), z.enum(ROLE_KEYS)),
  mergeContinuationRows: z.boolean().default(true),
});
export type ImportCreateInput = z.infer<typeof importCreateSchema>;

export const importConfirmSchema = z.object({
  /** Ghi đơn giá nhập vào báo giá NCC / lịch sử giá */
  recordPurchasePrices: z.boolean().default(false),
  supplierId: optUuid,
  quoteDate: z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Nhập ngày áp dụng giá'),
  priceIncludesVat: z.boolean().default(false),
  vatRate: z.preprocess((v) => (v === '' || v === null ? undefined : typeof v === 'number' ? String(v) : v), rateString.optional()),
  costBasis: z.enum(COST_BASES).default('EX_VAT'),
  /** Ghi giá thị trường / giá đã thầu vào lịch sử giá dạng THAM KHẢO */
  recordReferencePrices: z.boolean().default(true),
  categoryId: optUuid,
  decisions: z
    .array(z.object({ rowNumber: z.number().int(), decision: z.enum(['CREATE_NEW', 'LINK_EXISTING', 'SKIP']), materialId: optUuid }))
    .default([]),
});
export type ImportConfirmInput = z.infer<typeof importConfirmSchema>;

const boolQuery = z.preprocess((v) => v === true || v === 'true' || v === '1', z.boolean());
export const materialListQuerySchema = z.object({
  search: optText(200),
  categoryId: optUuid,
  disciplineCode: optText(30),
  supplierId: optUuid,
  priceStatus: z.enum(['ALL', 'MISSING', 'HAS_PRICE', 'EXPIRED']).default('ALL'),
  includeInactive: boolQuery.default(false),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type MaterialListQueryInput = z.infer<typeof materialListQuerySchema>;

export const quoteVoidSchema = z.object({ reason: z.string().trim().min(3, 'Nhập lý do hủy báo giá').max(500) });
