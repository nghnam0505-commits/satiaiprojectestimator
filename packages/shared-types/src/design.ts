import { z } from 'zod';
import { aiAttachmentSchema, aiPointSchema } from './ai';

/** Phương án thiết kế (Module 05, Sprint 7) */
export const DESIGN_STATUSES = {
  AI_DRAFT: 'AI soạn nháp',
  PENDING_REVIEW: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Không duyệt',
} as const;
export type DesignStatus = keyof typeof DESIGN_STATUSES;

export const DESIGN_SECTIONS = {
  requirements: 'Yêu cầu / cơ sở thiết kế',
  solution: 'Giải pháp kỹ thuật',
  standards: 'Tiêu chuẩn, quy chuẩn áp dụng',
  constructionSteps: 'Biện pháp / trình tự thi công',
  risks: 'Rủi ro và biện pháp giảm thiểu',
  engineeringChecks: 'Nội dung kỹ sư phải kiểm tra',
} as const;
export type DesignSectionKey = keyof typeof DESIGN_SECTIONS;

const ITEM_TYPES = ['MATERIAL', 'EQUIPMENT', 'LABOR', 'CONSUMABLE', 'SERVICE', 'WORK_PACKAGE'] as const;
const originEnum = z.enum(['EXTRACTED', 'INFERRED', 'USER_INPUT', 'UNVERIFIED']);
const qty = z.union([z.number(), z.string()]).nullish().transform((v) => {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).trim().replace(',', '.');
  return /^\d+(\.\d{1,4})?$/.test(s) ? s : null;
});
const nullText = (max: number) => z.string().trim().max(max).nullish().transform((v) => (v ? v : null));

/** Hạng mục thiết bị / vật tư chính của phương án – KHÔNG có giá */
export const designItemSchema = z.object({
  name: z.string().trim().min(1, 'Nhập tên hạng mục').max(500),
  spec: nullText(5000),
  itemType: z.enum(ITEM_TYPES).catch('MATERIAL'),
  unit: nullText(50),
  quantity: qty,
  quantityBasis: nullText(1000),
  origin: originEnum.catch('UNVERIFIED'),
  source: nullText(300),
});
export type DesignItem = z.infer<typeof designItemSchema>;

export const designPhaseSchema = z.object({
  phase: z.string().trim().min(1, 'Nhập tên giai đoạn').max(300),
  durationDays: z.union([z.number(), z.string()]).nullish().transform((v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isInteger(n) && n > 0 && n <= 3650 ? n : null;
  }),
  note: nullText(1000),
  origin: originEnum.catch('UNVERIFIED'),
});
export type DesignPhase = z.infer<typeof designPhaseSchema>;

const points = z.array(aiPointSchema).max(80).default([]);
export const designContentSchema = z.object({
  summary: z.string().trim().max(5000).default(''),
  requirements: points,
  solution: points,
  items: z.array(designItemSchema).max(300).default([]),
  standards: points,
  constructionSteps: points,
  schedule: z.array(designPhaseSchema).max(60).default([]),
  risks: points,
  engineeringChecks: points,
});
export type DesignContent = z.infer<typeof designContentSchema>;

export const designCreateSchema = z.object({
  disciplineId: z.string().uuid('Chọn bộ môn'),
  title: z.string().trim().min(1, 'Nhập tên phương án').max(255),
});
/** AI soạn nháp phương án – chỉ khi người dùng bấm, tài liệu mật cần xác nhận như Trợ lý AI */
export const designAiDraftSchema = designCreateSchema.extend({
  instructions: z.string().trim().min(1, 'Mô tả yêu cầu cho AI').max(10000),
  attachments: z.array(aiAttachmentSchema).max(5).default([]),
  confirmConfidential: z.boolean().default(false),
});
export type DesignAiDraftInput = z.infer<typeof designAiDraftSchema>;

export const designRevisionSchema = z.object({
  expectedVersion: z.number().int().min(1),
  content: designContentSchema,
  note: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(1000).nullable().optional()),
});
export type DesignRevisionInput = z.infer<typeof designRevisionSchema>;

export const designDecisionSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    decision: z.enum(['APPROVE', 'REJECT']),
    /** Người duyệt là người thật – bắt buộc ghi tên */
    approverName: z.string().trim().min(2, 'Nhập tên người duyệt').max(150),
    note: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(2000).nullable().optional()),
  })
  .refine((d) => d.decision !== 'REJECT' || !!d.note, { message: 'Ghi lý do không duyệt', path: ['note'] });
export type DesignDecisionInput = z.infer<typeof designDecisionSchema>;

export const designToBoqSchema = z.object({
  expectedVersion: z.number().int().min(1),
  categoryId: z.string().uuid('Chọn nhóm BOQ'),
  items: z
    .array(z.object({
      index: z.number().int().min(0),
      quantity: z.preprocess((v) => (v === '' || v === undefined ? null : typeof v === 'number' ? String(v) : v), z.string().trim().regex(/^\d+(\.\d{1,4})?$/, 'Khối lượng không hợp lệ').nullable()),
      quantityBasis: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(1000).nullable().optional()),
    }).refine((d) => d.quantity === null || !!d.quantityBasis, { message: 'Ghi cơ sở của khối lượng', path: ['quantityBasis'] }))
    .min(1, 'Chọn ít nhất một hạng mục')
    .max(300),
});
export type DesignToBoqInput = z.infer<typeof designToBoqSchema>;

// ───────── Nội dung điện: luôn gắn cờ kỹ sư kiểm tra ─────────
export const ELECTRICAL_CHECK_TEXT =
  'Kỹ sư điện phải tính toán và kiểm tra: công suất, dòng điện, tiết diện dây/cáp, sụt áp, CB/thiết bị bảo vệ, tiếp địa, khả năng chịu tải. Nội dung do AI/người soạn chưa phải kết quả tính toán.';
export const ELECTRICAL_CHECK_SOURCE = 'Quy tắc hệ thống';
const ELEC_RE = /điện|dây dẫn|aptomat|át[ -]?tô[ -]?mát|\b(M?CCB|MCB|ACB|RCBO|RCCB|ELCB|CB)\b|tiếp địa|nối đất|sụt áp|công suất|dòng điện|tủ phân phối|\b\d+\s?(kVA|kW|A|V)\b/i;

/** Chữ có nội dung điện (công suất, dòng, dây/cáp điện, CB, tiếp địa...)? */
export function textLooksElectrical(text: string): boolean {
  return ELEC_RE.test(text);
}

export function isElectricalDiscipline(d: { code: string; name: string }): boolean {
  return d.code === 'ELECTRICAL' || d.code === 'MEP_ELV' || /điện/i.test(d.name);
}

/** Phương án có nội dung điện (theo bộ môn hoặc theo chữ trong nội dung)? */
export function designHasElectrical(content: DesignContent, discipline: { code: string; name: string }): boolean {
  if (isElectricalDiscipline(discipline)) return true;
  const texts = [
    content.summary,
    ...(['requirements', 'solution', 'standards', 'constructionSteps', 'risks'] as const).flatMap((k) => content[k].map((p) => p.text)),
    ...content.items.flatMap((i) => [i.name, i.spec ?? '', i.unit ?? '']),
  ];
  return texts.some((t) => ELEC_RE.test(t));
}

/** Thêm dòng “kỹ sư phải kiểm tra” nếu có nội dung điện mà chưa có – không bao giờ bỏ đi. */
export function withElectricalCheck(content: DesignContent, discipline: { code: string; name: string }): DesignContent {
  if (!designHasElectrical(content, discipline)) return content;
  if (content.engineeringChecks.some((p) => p.text === ELECTRICAL_CHECK_TEXT)) return content;
  return { ...content, engineeringChecks: [{ text: ELECTRICAL_CHECK_TEXT, origin: 'INFERRED', source: ELECTRICAL_CHECK_SOURCE }, ...content.engineeringChecks] };
}

/** Chuẩn hóa JSON AI trả về (khoan dung): bỏ phần tử sai cấu trúc, khối lượng không có cơ sở → bỏ khối lượng. */
export function normalizeDesignDraft(raw: unknown): { content: DesignContent; rejected: number; quantityDropped: number } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  let rejected = 0;
  let quantityDropped = 0;
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  const pts = (v: unknown) =>
    arr(v).flatMap((x) => {
      const p = aiPointSchema.safeParse(typeof x === 'string' ? { text: x, origin: 'UNVERIFIED', source: null } : x);
      if (!p.success) { rejected++; return []; }
      return [p.data];
    }).slice(0, 80);
  const items = arr(r.items).flatMap((x) => {
    const p = designItemSchema.safeParse(x);
    if (!p.success) { rejected++; return []; }
    if (p.data.quantity !== null && !p.data.quantityBasis) { quantityDropped++; return [{ ...p.data, quantity: null }]; }
    return [p.data];
  }).slice(0, 300);
  const schedule = arr(r.schedule).flatMap((x) => {
    const p = designPhaseSchema.safeParse(x);
    if (!p.success) { rejected++; return []; }
    return [p.data];
  }).slice(0, 60);
  const content: DesignContent = {
    summary: typeof r.summary === 'string' ? r.summary.trim().slice(0, 5000) : '',
    requirements: pts(r.requirements), solution: pts(r.solution), items, standards: pts(r.standards),
    constructionSteps: pts(r.constructionSteps), schedule, risks: pts(r.risks), engineeringChecks: pts(r.engineeringChecks),
  };
  const empty = !content.summary && !items.length && !schedule.length && (Object.keys(DESIGN_SECTIONS) as DesignSectionKey[]).every((k) => !content[k].length);
  return empty ? null : { content, rejected, quantityDropped };
}
