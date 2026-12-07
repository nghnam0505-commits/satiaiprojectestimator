import { describe, expect, it } from 'vitest';
import { aiAnalysisSchema, aiBoqItemSchema, aiKeySchema, aiModelSchema, aiProviderUpdateSchema, aiRoutingSchema, aiSendSchema, aiSuggestionAcceptSchema } from './ai';

const U = '11111111-1111-4111-8111-111111111111';

describe('cấu hình AI', () => {
  it('provider: hạn mức trống → không giới hạn; URL phải hợp lệ', () => {
    expect(aiProviderUpdateSchema.parse({ enabled: true, baseUrl: 'http://localhost:11434/v1', monthlyTokenLimit: '', blockOverLimit: false }).monthlyTokenLimit).toBeNull();
    expect(aiProviderUpdateSchema.safeParse({ enabled: true, baseUrl: 'không phải url', monthlyTokenLimit: null }).success).toBe(false);
    expect(aiProviderUpdateSchema.safeParse({ enabled: true, baseUrl: 'http://x', monthlyTokenLimit: 0 }).success).toBe(false);
  });
  it('API Key: không khoảng trắng, đủ dài', () => {
    expect(aiKeySchema.safeParse({ apiKey: 'abc' }).success).toBe(false);
    expect(aiKeySchema.safeParse({ apiKey: 'sk abc defgh' }).success).toBe(false);
    expect(aiKeySchema.parse({ apiKey: '  sk-1234567890  ' }).apiKey).toBe('sk-1234567890');
  });
  it('model: năng lực mặc định TẮT (không giả định vision); giá tối đa 4 số lẻ', () => {
    const m = aiModelSchema.parse({ modelId: 'x', priceInPerMTok: '', priceOutPerMTok: '' });
    expect(m).toMatchObject({ supportsVision: false, supportsJson: false, capabilityVerified: false, priceInPerMTok: null });
    expect(aiModelSchema.safeParse({ modelId: 'x', priceInPerMTok: '0.12345' }).success).toBe(false);
  });
  it('định tuyến: tối đa 5 model dự phòng', () => {
    expect(aiRoutingSchema.safeParse({ primaryModelId: U, fallbackModelIds: Array(6).fill(U), visionModelId: '' }).success).toBe(false);
    expect(aiRoutingSchema.parse({ primaryModelId: '', fallbackModelIds: [], visionModelId: '' })).toEqual({ primaryModelId: null, fallbackModelIds: [], visionModelId: null });
  });
});

describe('gửi AI & đề xuất', () => {
  it('gửi: mặc định CHAT, chưa xác nhận tài liệu mật, tối đa 5 tài liệu', () => {
    expect(aiSendSchema.parse({ content: 'Hỏi' })).toMatchObject({ task: 'CHAT', attachments: [], confirmConfidential: false });
    expect(aiSendSchema.safeParse({ content: 'x', attachments: Array(6).fill({ documentId: U }) }).success).toBe(false);
    expect(aiSendSchema.parse({ content: 'x', attachments: [{ documentId: U }] }).attachments[0].mode).toBe('TEXT');
  });
  it('duyệt đề xuất: có khối lượng thì phải ghi cơ sở', () => {
    const base = { categoryId: U, itemType: 'MATERIAL', name: 'Cáp', description: '', unitName: 'm' };
    expect(aiSuggestionAcceptSchema.safeParse({ ...base, quantity: '10', quantityBasis: '' }).success).toBe(false);
    expect(aiSuggestionAcceptSchema.parse({ ...base, quantity: '10', quantityBasis: 'Đo bản vẽ' }).quantity).toBe('10');
    expect(aiSuggestionAcceptSchema.parse({ ...base, quantity: '', quantityBasis: '' }).quantity).toBeNull();
  });
  it('kết quả AI: nguồn lạ → Chưa xác minh; bỏ trường giá; khối lượng chuẩn hóa', () => {
    const a = aiAnalysisSchema.parse({ summary: [{ text: 'A', origin: 'BỊA' }], risks: 'không phải mảng' });
    expect(a.summary[0].origin).toBe('UNVERIFIED');
    expect(a.risks).toEqual([]);
    const i = aiBoqItemSchema.parse({ name: 'Ổ cắm', quantity: '12,5', unitPrice: 100000, origin: 'INFERRED' });
    expect(i.quantity).toBe('12.5');
    expect(i).not.toHaveProperty('unitPrice');
    expect(aiBoqItemSchema.parse({ name: 'X', quantity: 'khoảng 10' }).quantity).toBeNull();
  });
});
