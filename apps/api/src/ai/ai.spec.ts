import { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { resetEnvCache } from '../config/env';
import { adapters, AiCallError, extractJson, redact, type AiChatRequest, type AiProviderConn } from './adapters';
import { checkOrigin, normalizeAnalysis, normalizeBoqItems } from './ai-assistant.service';
import { monthStart } from './ai-config.service';
import { estimateCost } from './ai-gateway.service';
import { CryptoService } from './crypto.service';

const KEY = 'sk-test-SECRET-1234567890';

function withEnv(vars: Record<string, string>, fn: () => void) {
  const old = { ...process.env };
  Object.assign(process.env, { DATABASE_URL: 'postgresql://x', ...vars });
  resetEnvCache();
  try { fn(); } finally { process.env = old; resetEnvCache(); }
}

describe('CryptoService (AES-256-GCM)', () => {
  const crypto = new CryptoService();
  it('mã hóa rồi giải mã đúng; bản mã không chứa key, mỗi lần khác nhau', () => {
    withEnv({ APP_ENCRYPTION_KEY: randomBytes(32).toString('base64') }, () => {
      const a = crypto.encrypt(KEY);
      const b = crypto.encrypt(KEY);
      expect(a).toMatch(/^v1:/);
      expect(a).not.toContain(KEY);
      expect(a).not.toBe(b);
      expect(crypto.decrypt(a)).toBe(KEY);
    });
  });
  it('báo lỗi khi chưa cấu hình hoặc khóa sai độ dài', () => {
    withEnv({ APP_ENCRYPTION_KEY: '' }, () => {
      expect(crypto.isConfigured()).toBe(false);
      expect(() => crypto.encrypt(KEY)).toThrow(/APP_ENCRYPTION_KEY/);
    });
    withEnv({ APP_ENCRYPTION_KEY: randomBytes(16).toString('base64') }, () => expect(() => crypto.encrypt(KEY)).toThrow(/32 byte/));
  });
  it('không giải mã được khi đổi khóa (không trả key sai)', () => {
    let enc = '';
    withEnv({ APP_ENCRYPTION_KEY: randomBytes(32).toString('base64') }, () => { enc = crypto.encrypt(KEY); });
    withEnv({ APP_ENCRYPTION_KEY: randomBytes(32).toString('base64') }, () => expect(() => crypto.decrypt(enc)).toThrow(/Không giải mã/));
  });
});

describe('adapters (fetch giả lập)', () => {
  const realFetch = global.fetch;
  let calls: { url: string; init: RequestInit }[] = [];
  const respond = (status: number, body: unknown) => {
    global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
    }) as typeof fetch;
  };
  afterEach(() => { global.fetch = realFetch; calls = []; });
  const oa: AiProviderConn = { code: 'GROQ', baseUrl: 'https://x.test/v1/', apiKey: KEY, timeoutMs: 5000 };
  const gm: AiProviderConn = { code: 'GEMINI', baseUrl: 'https://g.test/v1beta', apiKey: KEY, timeoutMs: 5000 };
  const req: AiChatRequest = { system: 'SYS', messages: [{ role: 'user', parts: [{ type: 'text', text: 'Xin chào' }, { type: 'image', mime: 'image/png', data: 'AAAA' }] }], json: true, maxTokens: 100, temperature: 0.2 };

  it('OpenAI-compatible: gửi Bearer, ảnh dạng data URL, json_object; đọc token', async () => {
    respond(200, { choices: [{ message: { content: '{"a":1}' } }], usage: { prompt_tokens: 12, completion_tokens: 3 } });
    const r = await adapters.chat(oa, 'm1', req);
    expect(r).toEqual({ text: '{"a":1}', inputTokens: 12, outputTokens: 3 });
    expect(calls[0].url).toBe('https://x.test/v1/chat/completions');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.messages[0]).toEqual({ role: 'system', content: 'SYS' });
    expect(body.messages[1].content[1].image_url.url).toBe('data:image/png;base64,AAAA');
    expect(body.response_format).toEqual({ type: 'json_object' });
  });

  it('Gemini: key ở header (không ở URL), inline_data, usageMetadata', async () => {
    respond(200, { candidates: [{ content: { parts: [{ text: 'OK' }] } }], usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 2 } });
    const r = await adapters.chat(gm, 'gemini-x', req);
    expect(r).toEqual({ text: 'OK', inputTokens: 7, outputTokens: 2 });
    expect(calls[0].url).toBe('https://g.test/v1beta/models/gemini-x:generateContent');
    expect(calls[0].url).not.toContain(KEY);
    expect((calls[0].init.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY);
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.systemInstruction.parts[0].text).toBe('SYS');
    expect(body.contents[0].parts[1]).toEqual({ inline_data: { mime_type: 'image/png', data: 'AAAA' } });
    expect(body.generationConfig.responseMimeType).toBe('application/json');
  });

  it('Gemini: danh sách model bỏ tiền tố models/ và model không sinh nội dung', async () => {
    respond(200, { models: [{ name: 'models/a', displayName: 'A', inputTokenLimit: 1000, supportedGenerationMethods: ['generateContent'] }, { name: 'models/emb', supportedGenerationMethods: ['embedContent'] }] });
    expect(await adapters.listModels(gm)).toEqual([{ id: 'a', name: 'A', contextWindow: 1000 }]);
  });

  it.each([
    [401, { error: { message: 'bad key' } }, 'AUTH'],
    [403, { error: { message: 'denied' } }, 'AUTH'],
    [429, { error: { message: 'You exceeded your current quota' } }, 'QUOTA'],
    [429, { error: { message: 'Too many requests' } }, 'RATE_LIMIT'],
    [503, 'oops', 'SERVER'],
    [400, { error: 'model not found' }, 'BAD_REQUEST'],
  ])('HTTP %s → %s', async (status, body, code) => {
    respond(status, body);
    await expect(adapters.chat(oa, 'm', req)).rejects.toMatchObject({ code });
  });

  it('lỗi không làm lộ API Key', async () => {
    respond(401, { error: { message: `Incorrect API key provided: ${KEY}` } });
    const e = (await adapters.chat(oa, 'm', req).catch((x) => x)) as AiCallError;
    expect(e).toBeInstanceOf(AiCallError);
    expect(e.message).not.toContain(KEY);
  });

  it('mất kết nối → NETWORK; trả lời rỗng → BAD_RESPONSE', async () => {
    global.fetch = jest.fn(async () => { throw new TypeError('fetch failed'); }) as typeof fetch;
    await expect(adapters.chat(oa, 'm', req)).rejects.toMatchObject({ code: 'NETWORK' });
    respond(200, { choices: [{ message: { content: '' } }] });
    await expect(adapters.chat(oa, 'm', req)).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
  });

  describe('Anthropic Claude (SDK chính thức)', () => {
    const an: AiProviderConn = { code: 'ANTHROPIC', baseUrl: 'https://a.test/v1/', apiKey: KEY, timeoutMs: 5000 };
    const msg = (extra: Record<string, unknown>) => ({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-x', stop_sequence: null, usage: { input_tokens: 20, output_tokens: 5 }, ...extra });
    const anRespond = (status: number, body: unknown) => {
      global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(url), init: init ?? {} });
        return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
      }) as typeof fetch;
    };
    const sentBody = () => JSON.parse(String(calls[calls.length - 1].init.body));

    it('gửi đúng địa chỉ, không gửi temperature, ảnh base64, max_tokens tối thiểu; đọc chữ và token', async () => {
      anRespond(200, msg({ content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: '{"a":1}' }], stop_reason: 'end_turn' }));
      const r = await adapters.chat(an, 'claude-x', req);
      expect(r).toMatchObject({ text: '{"a":1}', inputTokens: 20, outputTokens: 5 });
      expect(calls[0].url).toBe('https://a.test/v1/messages');
      const b = sentBody();
      expect(b.temperature).toBeUndefined();
      expect(b.max_tokens).toBeGreaterThanOrEqual(16000);
      expect(b.system).toMatch(/^SYS/);
      expect(b.system).toMatch(/JSON/);
      expect(b.messages[0].content).toEqual([{ type: 'text', text: 'Xin chào' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }]);
      expect(b.fallbacks).toBeUndefined();
    });

    it('model hỗ trợ dự phòng phía máy chủ → bật fallbacks "default"', async () => {
      anRespond(200, msg({ content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' }));
      await adapters.chat(an, 'claude-opus-5-5', { ...req, json: false });
      expect(sentBody().fallbacks).toBe('default');
      expect(String(new Headers(calls[0].init.headers as HeadersInit).get('anthropic-beta'))).toContain('server-side-fallback-2026-07-01');
    });

    it('từ chối → BAD_REQUEST có lý do; hết credit → QUOTA; 429 → RATE_LIMIT; key không lộ', async () => {
      anRespond(200, msg({ content: [], stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'cyber', explanation: null } }));
      await expect(adapters.chat(an, 'claude-x', req)).rejects.toMatchObject({ code: 'BAD_REQUEST', message: expect.stringMatching(/từ chối/) });
      anRespond(400, { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } });
      await expect(adapters.chat(an, 'claude-x', req)).rejects.toMatchObject({ code: 'QUOTA' });
      anRespond(429, { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } });
      await expect(adapters.chat(an, 'claude-x', req)).rejects.toMatchObject({ code: 'RATE_LIMIT' });
      anRespond(401, { type: 'error', error: { type: 'authentication_error', message: `invalid x-api-key ${KEY}` } });
      const e = (await adapters.listModels(an).catch((x) => x)) as AiCallError;
      expect(e).toMatchObject({ code: 'AUTH' });
      expect(e.message).not.toContain(KEY);
    });

    it('danh sách model: tên hiển thị và cửa sổ ngữ cảnh', async () => {
      anRespond(200, { data: [{ type: 'model', id: 'claude-haiku-5-5', display_name: 'Claude Haiku 5.5', created_at: '2026-01-01T00:00:00Z', max_input_tokens: 1000000 }], has_more: false, first_id: 'claude-haiku-5-5', last_id: 'claude-haiku-5-5' });
      expect(await adapters.listModels(an)).toEqual([{ id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', contextWindow: 1000000 }]);
      expect(calls[0].url).toContain('https://a.test/v1/models');
    });
  });
});

describe('xử lý kết quả AI', () => {
  it('redact ẩn key, Bearer và key= trong URL', () => {
    expect(redact(`x ${KEY} Bearer abc.def key=zzz&y=1`, KEY)).toBe('x *** Bearer *** key=***&y=1');
  });

  it('extractJson đọc JSON thuần, trong ```json```, hoặc lẫn chữ; trả null khi không có', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('Đây:\n```json\n{"b":2}\n```')).toEqual({ b: 2 });
    expect(extractJson('Kết quả {"c":3} hết')).toEqual({ c: 3 });
    expect(extractJson('không có json')).toBeNull();
  });

  it('EXTRACTED không có hồ sơ đính kèm → Chưa xác minh', () => {
    expect(checkOrigin({ origin: 'EXTRACTED' as const }, false).origin).toBe('UNVERIFIED');
    expect(checkOrigin({ origin: 'EXTRACTED' as const }, true).origin).toBe('EXTRACTED');
  });

  it('normalizeAnalysis: nguồn lạ → UNVERIFIED, chuỗi thuần → UNVERIFIED, rỗng → null', () => {
    const a = normalizeAnalysis({ summary: [{ text: 'Văn phòng 3 tầng', origin: 'EXTRACTED', source: 'HS.pdf tr.1' }, 'Ý thô'], risks: [{ text: 'R', origin: 'ABC' }] }, true)!;
    expect(a.summary).toEqual([{ text: 'Văn phòng 3 tầng', origin: 'EXTRACTED', source: 'HS.pdf tr.1' }, { text: 'Ý thô', origin: 'UNVERIFIED', source: null }]);
    expect(a.risks[0].origin).toBe('UNVERIFIED');
    expect(a.scope).toEqual([]);
    expect(normalizeAnalysis({}, true)).toBeNull();
  });

  it('normalizeBoqItems: bỏ giá, bỏ khối lượng không có cơ sở, bỏ dòng sai', () => {
    const r = normalizeBoqItems({
      items: [
        { name: 'Cáp mạng Cat6', unit: 'm', quantity: 300, quantityBasis: null, unitPrice: 15000, cost: 1, origin: 'INFERRED', itemType: 'MATERIAL' },
        { name: 'Ổ cắm mạng', unit: 'cái', quantity: '24', quantityBasis: 'Đếm trên bản vẽ MB-01', origin: 'EXTRACTED', itemType: 'XYZ' },
        { name: '' },
      ],
      notes: ['Cần khảo sát trần'],
    }, false)!;
    expect(r.items).toHaveLength(2);
    expect(r.rejected).toBe(1);
    expect(r.items[0]).not.toHaveProperty('unitPrice');
    expect(r.items[0]).not.toHaveProperty('cost');
    expect(r.items[0]).toMatchObject({ quantity: null, quantityDropped: true });
    expect(r.items[1]).toMatchObject({ quantity: '24', quantityBasis: 'Đếm trên bản vẽ MB-01', itemType: 'MATERIAL', origin: 'UNVERIFIED', quantityDropped: false });
    expect(r.notes[0].origin).toBe('UNVERIFIED');
  });

  it('estimateCost theo giá người dùng nhập; null khi thiếu giá', () => {
    const m = { priceInPerMTok: new Prisma.Decimal('0.10'), priceOutPerMTok: new Prisma.Decimal('0.40') };
    expect(estimateCost(m, 1_000_000, 500_000)!.toString()).toBe('0.3');
    expect(estimateCost(m, 1234, 56)!.toString()).toBe('0.000146');
    expect(estimateCost({ priceInPerMTok: null, priceOutPerMTok: null }, 1, 1)).toBeNull();
    expect(estimateCost(m, null, 1)).toBeNull();
  });

  it('monthStart theo giờ Việt Nam', () => {
    expect(monthStart(new Date('2026-12-31T18:00:00Z')).toISOString()).toBe('2026-12-31T17:00:00.000Z'); // 01/01/2027 01:00 VN
    expect(monthStart(new Date('2026-12-07T05:00:00Z')).toISOString()).toBe('2026-11-30T17:00:00.000Z');
  });
});
