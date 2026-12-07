import { z } from 'zod';
import { decimalString } from './schemas';

export const BOQ_ITEM_TYPES = {
  MATERIAL: 'Vật tư',
  EQUIPMENT: 'Thiết bị',
  LABOR: 'Nhân công',
  CONSUMABLE: 'Vật tư phụ',
  SERVICE: 'Dịch vụ',
  WORK_PACKAGE: 'Gói công việc',
} as const;
export type BoqItemTypeCode = keyof typeof BOQ_ITEM_TYPES;
const ITEM_TYPE_KEYS = Object.keys(BOQ_ITEM_TYPES) as [BoqItemTypeCode, ...BoqItemTypeCode[]];

/** Phải khớp QUANTITY_FORMULAS trong @sati/calculation-engine */
export const BOQ_FORMULA_TYPES = {
  MANUAL: { label: 'Nhập thủ công', params: ['quantity'] },
  L_W: { label: 'Dài × Rộng', params: ['length', 'width'] },
  L_W_H: { label: 'Dài × Rộng × Cao', params: ['length', 'width', 'height'] },
  QTY_X_POSITIONS: { label: 'Số lượng × Số vị trí', params: ['quantityPerPosition', 'positions'] },
  POINTS_X_NORM: { label: 'Số điểm × Định mức', params: ['points', 'normPerPoint'] },
  DRAWING: { label: 'Khối lượng theo bản vẽ', params: ['quantity'] },
} as const;
export type BoqFormulaTypeCode = keyof typeof BOQ_FORMULA_TYPES;
const FORMULA_KEYS = Object.keys(BOQ_FORMULA_TYPES) as [BoqFormulaTypeCode, ...BoqFormulaTypeCode[]];
export const BOQ_FORMULA_PARAM_LABELS: Record<string, string> = {
  quantity: 'Khối lượng', length: 'Dài', width: 'Rộng', height: 'Cao', quantityPerPosition: 'Số lượng / vị trí',
  positions: 'Số vị trí', points: 'Số điểm', normPerPoint: 'Định mức / điểm',
};

export const BOQ_COST_SOURCES = { NONE: 'Chưa có giá vốn', LIBRARY_QUOTE: 'Theo báo giá trong thư viện', LABOR_RATE: 'Theo đơn giá nhân công (thư viện)', MANUAL: 'Nhập tay (ghi rõ nguồn)' } as const;

const optText = (max: number) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v === null ? undefined : v), z.string().trim().max(max).optional());
const optUuid = z.preprocess((v) => (v === '' || v === null ? undefined : v), z.string().uuid().optional());
const optDecimal = z.preprocess((v) => (v === '' || v === null ? undefined : typeof v === 'number' ? String(v) : v), decimalString.optional());

export const disciplineSchema = z.object({
  code: z.string().trim().min(1, 'Nhập mã bộ môn').max(30).regex(/^[A-Za-z0-9_]+$/, 'Mã chỉ gồm chữ không dấu, số, _'),
  name: z.string().trim().min(1, 'Nhập tên bộ môn').max(150),
});
export type DisciplineInput = z.infer<typeof disciplineSchema>;

export const boqSheetCreateSchema = z.object({ name: optText(255) });

export const boqCategorySchema = z.object({
  disciplineId: z.string().uuid('Chọn bộ môn'),
  name: z.string().trim().min(1, 'Nhập tên nhóm').max(255),
});
export type BoqCategoryInput = z.infer<typeof boqCategorySchema>;

const itemFields = {
  categoryId: z.string().uuid('Chọn nhóm'),
  itemType: z.enum(ITEM_TYPE_KEYS),
  materialId: optUuid,
  name: z.string().trim().min(1, 'Nhập tên hạng mục').max(500),
  description: optText(5000),
  brand: optText(100),
  model: optText(150),
  origin: optText(100),
  unitName: optText(50),
  formulaType: z.enum(FORMULA_KEYS),
  formulaParams: z.record(z.string(), z.preprocess((v) => (v === null ? '' : typeof v === 'number' ? String(v) : v), z.string().trim())).default({}),
  factor: optDecimal,
  factorConfirmed: z.boolean().default(false),
  /** Tham chiếu bản vẽ – bắt buộc khi khối lượng lấy theo bản vẽ */
  drawingRef: optText(255),
  /** Định mức đã xác nhận (chỉ dùng với công thức Số điểm × Định mức) */
  normId: optUuid,
  /** Đơn giá nhân công đã xác nhận – dùng với nguồn giá LABOR_RATE */
  laborRateId: optUuid,
  costSource: z.enum(['NONE', 'LIBRARY_QUOTE', 'LABOR_RATE', 'MANUAL']),
  unitCost: optDecimal,
  costNote: optText(500),
  note: optText(2000),
};

export const boqItemSchema = z
  .object(itemFields)
  .refine((d) => !d.normId || d.formulaType === 'POINTS_X_NORM', { message: 'Định mức chỉ dùng với công thức Số điểm × Định mức', path: ['normId'] })
  .refine((d) => d.costSource !== 'MANUAL' || d.unitCost !== undefined, { message: 'Nhập giá vốn', path: ['unitCost'] })
  .refine((d) => d.costSource !== 'MANUAL' || !!d.costNote, { message: 'Ghi nguồn của giá vốn nhập tay', path: ['costNote'] })
  .refine((d) => d.costSource !== 'LIBRARY_QUOTE' || !!d.materialId, { message: 'Chọn vật tư trong thư viện để lấy giá', path: ['materialId'] })
  .refine((d) => d.costSource !== 'LABOR_RATE' || !!d.laborRateId, { message: 'Chọn đơn giá nhân công trong thư viện', path: ['laborRateId'] });
export type BoqItemInput = z.infer<typeof boqItemSchema>;

/** Sửa nhanh trên bảng (chỉ các trường gửi lên). `expectedUpdatedAt` để chống ghi đè khi 2 nơi cùng sửa. */
export const boqItemPatchSchema = z.object({
  expectedUpdatedAt: z.string().min(1),
  name: z.string().trim().min(1, 'Nhập tên hạng mục').max(500).optional(),
  unitName: optText(50),
  quantity: z.preprocess((v) => (v === null ? '' : typeof v === 'number' ? String(v) : v), z.union([z.literal(''), decimalString]).optional()),
  unitCost: z.preprocess((v) => (v === null ? '' : typeof v === 'number' ? String(v) : v), z.union([z.literal(''), decimalString]).optional()),
  costNote: optText(500),
  note: optText(2000),
  itemType: z.enum(ITEM_TYPE_KEYS).optional(),
});
export type BoqItemPatchInput = z.infer<typeof boqItemPatchSchema>;

export const boqPasteSchema = z.object({
  categoryId: z.string().uuid(),
  itemType: z.enum(ITEM_TYPE_KEYS).default('MATERIAL'),
  rows: z
    .array(z.object({
      name: z.string().trim().min(1, 'Thiếu tên hạng mục').max(500),
      unitName: optText(50),
      quantity: optDecimal,
      unitCost: optDecimal,
      brand: optText(100),
      model: optText(150),
      origin: optText(100),
      note: optText(2000),
    }))
    .min(1, 'Không có dòng nào')
    .max(500, 'Tối đa 500 dòng mỗi lần dán'),
  costNote: optText(500),
});
export type BoqPasteInput = z.infer<typeof boqPasteSchema>;

export const boqApproveSchema = z.object({ itemIds: z.array(z.string().uuid()).min(1), note: optText(1000) });
export const boqUnlockSchema = z.object({ itemIds: z.array(z.string().uuid()).min(1), reason: z.string().trim().min(3, 'Nhập lý do mở khóa').max(1000) });
export const boqRevisionSchema = z.object({ note: optText(1000) });
export const boqFromImportSchema = z.object({
  importBatchId: z.string().uuid(),
  disciplineId: z.string().uuid('Chọn bộ môn'),
  itemType: z.enum(ITEM_TYPE_KEYS).default('MATERIAL'),
});
export type BoqFromImportInput = z.infer<typeof boqFromImportSchema>;

export const boqCategoryRenameSchema = z.object({ name: z.string().trim().min(1, 'Nhập tên hạng mục').max(255) });
export const boqItemIdsSchema = z.object({ itemIds: z.array(z.string().uuid()).min(1, 'Chọn ít nhất một dòng').max(500) });
