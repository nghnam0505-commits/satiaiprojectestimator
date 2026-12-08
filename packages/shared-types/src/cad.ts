import { z } from 'zod';
import { BOQ_ITEM_TYPES, type BoqItemTypeCode } from './boq';
import { decimalString } from './schemas';

/** Kết quả phân tích bản vẽ DXF (document-processor /cad/dxf) – số đo hình học, chưa phải khối lượng chính thức. */
export interface CadLayer { name: string; color: number; isOff: boolean; isFrozen: boolean; entityCount: number }
export interface CadBlockCount { block: string; layer: string; count: number }
export interface CadLayerLength { layer: string; entityCount: number; length: number; lengthM: number | null; byType: Record<string, number> }
export interface CadLayerArea { layer: string; count: number; area: number; areaM2: number | null }
export interface CadText { text: string; layer: string; type: 'TEXT' | 'MTEXT'; x: number; y: number }
export interface CadDimension { layer: string; measurement: number | null; textOverride: string | null; dimType: number }
export interface CadResult {
  fileName: string;
  dxfVersion: string;
  units: { insunits: number; name: string | null; toMeter: number | null };
  modelSpaceEntities: number;
  layers: CadLayer[];
  blocks: CadBlockCount[];
  lengths: CadLayerLength[];
  areas: CadLayerArea[];
  texts: CadText[];
  textTotal: number;
  dimensions: CadDimension[];
  dimensionTotal: number;
  skipped: Record<string, number>;
  warnings: string[];
  convertedFrom?: 'DWG';
  converter?: string;
}

export const CAD_EXTENSIONS = ['dxf', 'dwg'] as const;

/** Loại số liệu bản vẽ có thể đưa vào BOQ */
export const CAD_QUANTITY_KINDS = {
  BLOCK_COUNT: { label: 'Đếm block', defaultUnit: 'cái' },
  LAYER_LENGTH: { label: 'Tổng chiều dài theo layer', defaultUnit: 'm' },
  CLOSED_AREA: { label: 'Diện tích polyline kín theo layer', defaultUnit: 'm2' },
} as const;
export type CadQuantityKind = keyof typeof CAD_QUANTITY_KINDS;
const KIND_KEYS = Object.keys(CAD_QUANTITY_KINDS) as [CadQuantityKind, ...CadQuantityKind[]];
const ITEM_TYPE_KEYS = Object.keys(BOQ_ITEM_TYPES) as [BoqItemTypeCode, ...BoqItemTypeCode[]];

const optText = (max: number) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v === null ? undefined : v), z.string().trim().max(max).optional());

/**
 * Một dòng người dùng chọn đưa vào BOQ. Khối lượng KHÔNG gửi từ trình duyệt:
 * máy chủ tính lại từ kết quả phân tích đã lưu (block + layer / layer).
 */
export const cadToBoqLineSchema = z
  .object({
    kind: z.enum(KIND_KEYS),
    layer: z.string().min(1).max(255),
    block: optText(255),
    categoryId: z.string().uuid('Chọn nhóm BOQ'),
    itemType: z.enum(ITEM_TYPE_KEYS).default('MATERIAL'),
    name: z.string().trim().min(1, 'Nhập tên hạng mục').max(500),
    unitName: optText(50),
    /** Hệ số (vd. hao hụt) – chỉ áp dụng khi người dùng xác nhận */
    factor: z.preprocess((v) => (v === '' || v === null ? undefined : typeof v === 'number' ? String(v) : v), decimalString.optional()),
    factorConfirmed: z.boolean().default(false),
    note: optText(2000),
  })
  .refine((d) => d.kind !== 'BLOCK_COUNT' || !!d.block, { message: 'Chọn block cần đếm', path: ['block'] });
export type CadToBoqLine = z.infer<typeof cadToBoqLineSchema>;

export const cadToBoqSchema = z.object({
  lines: z.array(cadToBoqLineSchema).min(1, 'Chọn ít nhất một số liệu').max(200),
  /**
   * Bản vẽ không ghi đơn vị: người dùng phải nhập số mét / 1 đơn vị bản vẽ và xác nhận
   * (vd. 0.001 nếu vẽ theo mm). Bị bỏ qua khi bản vẽ đã có đơn vị.
   */
  unitToMeter: z.preprocess((v) => (v === '' || v === null ? undefined : typeof v === 'number' ? String(v) : v),
    z.string().trim().regex(/^\d+(\.\d{1,9})?$/, 'Hệ số đơn vị không hợp lệ').optional()),
  unitConfirmed: z.boolean().default(false),
});
export type CadToBoqInput = z.infer<typeof cadToBoqSchema>;

export function cadLineReference(kind: CadQuantityKind, layer: string, block?: string | null): string {
  if (kind === 'BLOCK_COUNT') return `Block "${block ?? ''}" · layer ${layer}`;
  if (kind === 'LAYER_LENGTH') return `Chiều dài · layer ${layer}`;
  return `Diện tích polyline kín · layer ${layer}`;
}
