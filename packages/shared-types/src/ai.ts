import { z } from 'zod';

const toNull = (v: unknown) => (v === '' || v === undefined ? null : v);

export const AI_PROVIDERS = {
  ANTHROPIC: { name: 'Anthropic Claude', defaultBaseUrl: 'https://api.anthropic.com', needsKey: true, external: true },
  GEMINI: { name: 'Google Gemini', defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta', needsKey: true, external: true },
  GROQ: { name: 'Groq', defaultBaseUrl: 'https://api.groq.com/openai/v1', needsKey: true, external: true },
  OLLAMA: { name: 'Ollama (chạy trên máy)', defaultBaseUrl: 'http://localhost:11434/v1', needsKey: false, external: false },
  OPENAI: { name: 'OpenAI API', defaultBaseUrl: 'https://api.openai.com/v1', needsKey: true, external: true },
} as const;
export type AiProviderCodeKey = keyof typeof AI_PROVIDERS;
export const AI_PROVIDER_CODES = Object.keys(AI_PROVIDERS) as AiProviderCodeKey[];

/** Nguồn của từng mục trong kết quả AI (Module 03) */
export const AI_ORIGINS = {
  EXTRACTED: 'Lấy từ hồ sơ',
  INFERRED: 'AI suy luận',
  USER_INPUT: 'Người dùng nhập',
  UNVERIFIED: 'Chưa xác minh',
} as const;
export type AiOrigin = keyof typeof AI_ORIGINS;

export const AI_TASKS = { CHAT: 'Hỏi đáp', ANALYZE: 'Phân tích yêu cầu dự án', BOQ_SUGGEST: 'Đề xuất hạng mục BOQ' } as const;
export type AiTask = keyof typeof AI_TASKS;

export const aiProviderUpdateSchema = z.object({
  enabled: z.boolean(),
  baseUrl: z.string().trim().url('Địa chỉ API không hợp lệ').max(500),
  monthlyTokenLimit: z.preprocess(toNull, z.coerce.number().int().min(1, 'Hạn mức phải > 0').max(1e12).nullable()),
  blockOverLimit: z.boolean().default(false),
});
export type AiProviderUpdate = z.infer<typeof aiProviderUpdateSchema>;

export const aiKeySchema = z.object({ apiKey: z.string().trim().min(8, 'API Key quá ngắn').max(500).refine((s) => !/\s/.test(s), 'API Key không được chứa khoảng trắng') });

const optPrice = z.preprocess(toNull, z.string().trim().regex(/^\d+(\.\d{1,4})?$/, 'Giá dạng số, tối đa 4 chữ số thập phân').nullable());
export const aiModelSchema = z.object({
  modelId: z.string().trim().min(1, 'Nhập mã model').max(150),
  displayName: z.preprocess(toNull, z.string().trim().max(200).nullable()),
  supportsVision: z.boolean().default(false),
  supportsJson: z.boolean().default(false),
  supportsReasoning: z.boolean().default(false),
  contextWindow: z.preprocess(toNull, z.coerce.number().int().min(1).nullable()),
  priceInPerMTok: optPrice,
  priceOutPerMTok: optPrice,
  capabilityVerified: z.boolean().default(false),
  isActive: z.boolean().default(true),
});
export type AiModelInput = z.infer<typeof aiModelSchema>;

/** Model mặc định + chuỗi dự phòng (theo thứ tự) + model dùng khi cần đọc ảnh */
export const aiRoutingSchema = z.object({
  primaryModelId: z.preprocess(toNull, z.string().uuid().nullable()),
  fallbackModelIds: z.array(z.string().uuid()).max(5).default([]),
  visionModelId: z.preprocess(toNull, z.string().uuid().nullable()),
});
export type AiRouting = z.infer<typeof aiRoutingSchema>;

export const aiConversationSchema = z.object({ projectId: z.string().uuid(), title: z.string().trim().min(1, 'Nhập tiêu đề').max(255) });

export const aiAttachmentSchema = z.object({
  documentId: z.string().uuid(),
  /** Trang PDF được chọn (đánh số từ 1). Bỏ trống = tối đa các trang đầu theo giới hạn */
  pages: z.array(z.number().int().min(1)).max(50).optional(),
  /** TEXT = gửi chữ trích từ PDF; IMAGE = gửi ảnh trang (cần model có vision); OCR = nhận dạng chữ cục bộ (Tesseract) rồi gửi chữ */
  mode: z.enum(['TEXT', 'IMAGE', 'OCR']).default('TEXT'),
});
export const aiSendSchema = z.object({
  task: z.enum(['CHAT', 'ANALYZE', 'BOQ_SUGGEST']).default('CHAT'),
  content: z.string().trim().min(1, 'Nhập nội dung').max(20000),
  attachments: z.array(aiAttachmentSchema).max(5).default([]),
  /** Bắt buộc true khi đính kèm tài liệu mật và có provider bên ngoài trong chuỗi gọi */
  confirmConfidential: z.boolean().default(false),
});
export type AiSendInput = z.infer<typeof aiSendSchema>;

const decimalString = z.string().trim().regex(/^\d+(\.\d{1,4})?$/, 'Số lượng không hợp lệ');
export const aiSuggestionAcceptSchema = z
  .object({
    categoryId: z.string().uuid('Chọn nhóm BOQ'),
    itemType: z.enum(['MATERIAL', 'EQUIPMENT', 'LABOR', 'CONSUMABLE', 'SERVICE', 'WORK_PACKAGE']),
    name: z.string().trim().min(1).max(500),
    description: z.preprocess(toNull, z.string().trim().max(5000).nullable()),
    unitName: z.preprocess(toNull, z.string().trim().max(50).nullable()),
    /** Khối lượng chỉ ghi khi người dùng xác nhận và ghi cơ sở; để trống = dòng chưa có khối lượng */
    quantity: z.preprocess(toNull, decimalString.nullable()),
    quantityBasis: z.preprocess(toNull, z.string().trim().max(1000).nullable()),
  })
  .refine((d) => d.quantity === null || !!d.quantityBasis, { message: 'Ghi cơ sở của khối lượng (bản vẽ, khảo sát…) – không dùng khối lượng AI đề xuất khi chưa có cơ sở', path: ['quantityBasis'] });
export type AiSuggestionAccept = z.infer<typeof aiSuggestionAcceptSchema>;
export const aiSuggestionRejectSchema = z.object({ note: z.preprocess(toNull, z.string().trim().max(1000).nullable()) });

// ───────── Kết quả có cấu trúc AI trả về (kiểm tra ở backend, không tin tưởng tuyệt đối) ─────────
const originEnum = z.enum(['EXTRACTED', 'INFERRED', 'USER_INPUT', 'UNVERIFIED']).catch('UNVERIFIED');
export const aiPointSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  origin: originEnum,
  source: z.string().trim().max(300).nullish().transform((v) => v ?? null),
});
export type AiPoint = z.infer<typeof aiPointSchema>;
const points = z.array(z.union([aiPointSchema, z.string().trim().min(1).transform((text) => ({ text, origin: 'UNVERIFIED' as const, source: null }))])).max(60).catch([]);

export const aiAnalysisSchema = z.object({
  summary: points.default([]),
  scope: points.default([]),
  categories: points.default([]),
  missingInfo: points.default([]),
  surveyQuestions: points.default([]),
  proposals: points.default([]),
  risks: points.default([]),
  schedule: points.default([]),
});
export type AiAnalysis = z.infer<typeof aiAnalysisSchema>;
export const AI_ANALYSIS_SECTIONS: Record<keyof AiAnalysis, string> = {
  summary: 'Tóm tắt yêu cầu khách hàng',
  scope: 'Phạm vi dự án',
  categories: 'Nhóm hạng mục',
  missingInfo: 'Thông tin còn thiếu',
  surveyQuestions: 'Câu hỏi cần khảo sát',
  proposals: 'Đề xuất phương án triển khai',
  risks: 'Rủi ro',
  schedule: 'Tiến độ sơ bộ',
};

export const aiBoqItemSchema = z.object({
  discipline: z.string().trim().max(100).nullish().transform((v) => v ?? null),
  category: z.string().trim().max(200).nullish().transform((v) => v ?? null),
  itemType: z.enum(['MATERIAL', 'EQUIPMENT', 'LABOR', 'CONSUMABLE', 'SERVICE', 'WORK_PACKAGE']).catch('MATERIAL'),
  name: z.string().trim().min(1).max(500),
  description: z.string().trim().max(5000).nullish().transform((v) => v ?? null),
  unit: z.string().trim().max(50).nullish().transform((v) => v ?? null),
  quantity: z.union([z.number(), z.string()]).nullish().transform((v) => {
    if (v === null || v === undefined || v === '') return null;
    const s = String(v).trim().replace(',', '.');
    return /^\d+(\.\d{1,4})?$/.test(s) ? s : null;
  }),
  quantityBasis: z.string().trim().max(1000).nullish().transform((v) => v ?? null),
  origin: originEnum,
  source: z.string().trim().max(300).nullish().transform((v) => v ?? null),
});
export type AiBoqItem = z.infer<typeof aiBoqItemSchema>;
export const aiBoqSuggestionSchema = z.object({
  items: z.array(z.unknown()).max(200).default([]),
  notes: points.default([]),
});
