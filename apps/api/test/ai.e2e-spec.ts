import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { authed } from './auth-helper';
import { resetEnvCache } from '../src/config/env';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { startStub } = require('./ai-stub-server.js') as { startStub: (port?: number, key?: string) => Promise<Stub> };

interface Stub { base: string; apiKey: string; requests: { path: string; headers: Record<string, string>; body: unknown; raw: string }[]; close: () => Promise<void> }

/**
 * Sprint 6 – Tích hợp AI. Dùng máy chủ AI GIẢ LẬP (test/ai-stub-server.js), không gọi AI thật.
 * Cần document-processor (DOCUMENT_PROCESSOR_URL_TEST – scripts/check-all.sh tự chạy) để đọc PDF.
 */
const repoRoot = path.resolve(__dirname, '..', '..', '..');

/** PDF tối thiểu: mỗi phần tử là chữ của một trang; chuỗi rỗng = trang không có lớp chữ (giống bản scan). */
function makePdf(pages: string[]): Buffer {
  const objs: string[] = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids: string[] = [];
  pages.forEach((text, i) => {
    const pageId = 4 + i * 2;
    kids.push(`${pageId} 0 R`);
    const stream = text ? `BT /F1 14 Tf 72 760 Td (${text}) Tj ET` : '';
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId + 1} 0 R >>`);
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/** Các bước đọc PDF cần document-processor; thiếu thì bỏ qua phần đó (check-all.sh luôn chạy processor). */
const hasProcessor = !!process.env.DOCUMENT_PROCESSOR_URL_TEST;

describe('Sprint 6 – Tích hợp AI (máy chủ AI giả lập)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let stub: Stub;
  let storageRoot: string;
  let projectId: string;
  let categoryId: string;
  let convId: string;
  let docId: string;
  let imgDocId: string;
  const models: Record<string, string> = {};
  const http = () => authed(app.getHttpServer());
  const GROQ_KEY = 'sk-stub-key-0001';

  beforeAll(async () => {
    const envFile = path.join(repoRoot, '.env');
    if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
    process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
    storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sati-storage-'));
    process.env.STORAGE_ROOT = storageRoot;
    process.env.DOCUMENT_PROCESSOR_URL = process.env.DOCUMENT_PROCESSOR_URL_TEST ?? 'http://127.0.0.1:59999';
    process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    process.env.AI_TIMEOUT_MS = '10000';
    resetEnvCache();
    stub = await startStub(0, GROQ_KEY);
    const { AppModule } = await import('../src/app.module');
    const { configureApp } = await import('../src/bootstrap');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_TEST } } });

    projectId = (await http().post('/api/projects').send({ name: 'Dự án AI (MẪU)', scopeOfWork: 'Thi công mạng LAN 120 điểm' }).expect(201)).body.id;
    await http().post(`/api/projects/${projectId}/boq`).send({}).expect(201);
    const d = (await http().get('/api/disciplines').expect(200)).body as { id: string; code: string }[];
    categoryId = (await http().post(`/api/projects/${projectId}/boq/categories`).send({ disciplineId: d[0].id, name: 'Mạng (AI)' }).expect(201)).body.id;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await app?.close();
    await stub?.close();
    fs.rmSync(storageRoot, { recursive: true, force: true });
  });

  describe('Cấu hình provider & API Key', () => {
    it('tạo sẵn 5 provider ở trạng thái TẮT, không trả key', async () => {
      const r = (await http().get('/api/ai/providers').expect(200)).body;
      expect(r.encryptionConfigured).toBe(true);
      expect(r.providers.map((p: { code: string }) => p.code)).toEqual(['GEMINI', 'GROQ', 'OLLAMA', 'OPENAI', 'ANTHROPIC']);
      for (const p of r.providers) {
        expect(p.enabled).toBe(false);
        expect(p).not.toHaveProperty('apiKeyEncrypted');
        expect(p.hasApiKey).toBe(false);
      }
      expect(r.routing).toEqual({ primaryModelId: null, fallbackModelIds: [], visionModelId: null });
    });

    it('không bật được provider cần key khi chưa có key', async () => {
      const r = await http().put('/api/ai/providers/GROQ').send({ enabled: true, baseUrl: `${stub.base}/oa/v1`, monthlyTokenLimit: null, blockOverLimit: false }).expect(400);
      expect(r.body.message).toMatch(/API Key/);
    });

    it('lưu key đã mã hóa: không trả ra API, không nằm trong DB/audit dạng rõ', async () => {
      await http().put('/api/ai/providers/GROQ/key').send({ apiKey: 'có khoảng trắng 123' }).expect(400);
      const r = await http().put('/api/ai/providers/GROQ/key').send({ apiKey: GROQ_KEY }).expect(200);
      expect(JSON.stringify(r.body)).not.toContain(GROQ_KEY);
      const g = r.body.providers.find((p: { code: string }) => p.code === 'GROQ');
      expect(g).toMatchObject({ hasApiKey: true, apiKeyLast4: '0001' });
      const row = await prisma.aiProvider.findUniqueOrThrow({ where: { code: 'GROQ' } });
      expect(row.apiKeyEncrypted).toMatch(/^v1:/);
      expect(row.apiKeyEncrypted).not.toContain(GROQ_KEY);
      const audits = await prisma.auditLog.findMany({ where: { entityType: 'ai_provider' } });
      expect(JSON.stringify(audits)).not.toContain(GROQ_KEY);
      expect(audits.map((a) => a.action)).toContain('SET_API_KEY');
    });

    it('kiểm tra kết nối lấy danh sách model, không tự gán năng lực vision', async () => {
      await http().put('/api/ai/providers/GROQ').send({ enabled: true, baseUrl: `${stub.base}/oa/v1`, monthlyTokenLimit: null, blockOverLimit: false }).expect(200);
      const t = (await http().post('/api/ai/providers/GROQ/test').expect(201)).body;
      expect(t).toMatchObject({ ok: true, models: 4 });
      const list = (await http().get('/api/ai/providers').expect(200)).body.providers.find((p: { code: string }) => p.code === 'GROQ');
      expect(list.lastTestOk).toBe(true);
      for (const m of list.models) {
        expect(m).toMatchObject({ source: 'PROVIDER_LIST', supportsVision: false, capabilityVerified: false });
        models[m.modelId] = m.id;
      }
      // Gửi đúng header Bearer tới provider
      expect(stub.requests.find((q) => q.path === '/oa/v1/models')!.headers.authorization).toBe(`Bearer ${GROQ_KEY}`);
    });

    it('key sai → báo lỗi xác thực, không lộ key', async () => {
      await http().put('/api/ai/providers/GEMINI/key').send({ apiKey: 'AIza-wrong-key-999' }).expect(200);
      await http().put('/api/ai/providers/GEMINI').send({ enabled: true, baseUrl: `${stub.base}/gm/v1beta`, monthlyTokenLimit: null, blockOverLimit: false }).expect(200);
      const t = (await http().post('/api/ai/providers/GEMINI/test').expect(201)).body;
      expect(t.ok).toBe(false);
      expect(t.message).toMatch(/Yêu cầu không hợp lệ|API Key/);
      expect(t.message).not.toContain('AIza-wrong-key-999');
      await http().put('/api/ai/providers/GEMINI/key').send({ apiKey: GROQ_KEY }).expect(200);
      expect((await http().post('/api/ai/providers/GEMINI/test').expect(201)).body).toMatchObject({ ok: true, models: 4 });
      // Gemini: key ở header, không ở URL
      const q = stub.requests.filter((x) => x.path.startsWith('/gm/')).pop()!;
      expect(q.headers['x-goog-api-key']).toBe(GROQ_KEY);
      expect(q.path).not.toContain(GROQ_KEY);
    });

    it('Ollama không cần key; xóa key tắt provider', async () => {
      await http().put('/api/ai/providers/OLLAMA/key').send({ apiKey: 'không-cần-key' }).expect(400);
      await http().put('/api/ai/providers/OLLAMA').send({ enabled: true, baseUrl: `${stub.base}/ol/v1`, monthlyTokenLimit: null, blockOverLimit: false }).expect(200);
      expect((await http().post('/api/ai/providers/OLLAMA/test').expect(201)).body.ok).toBe(true);
      const r = (await http().delete('/api/ai/providers/GEMINI/key').expect(200)).body.providers.find((p: { code: string }) => p.code === 'GEMINI');
      expect(r).toMatchObject({ hasApiKey: false, enabled: false });
    });

    it('cập nhật năng lực model và giá tham khảo (người dùng nhập)', async () => {
      const body = { modelId: 'stub-vision', displayName: 'Stub Vision', supportsVision: true, supportsJson: true, supportsReasoning: false, contextWindow: 8192, priceInPerMTok: '0.10', priceOutPerMTok: '0.40', capabilityVerified: true, isActive: true };
      const r = (await http().put(`/api/ai/models/${models['stub-vision']}`).send(body).expect(200)).body;
      expect(r).toMatchObject({ supportsVision: true, priceInPerMTok: '0.1', priceOutPerMTok: '0.4' });
      await http().put(`/api/ai/models/${models['stub-chat']}`).send({ ...body, modelId: 'stub-chat', supportsVision: false, priceInPerMTok: '1', priceOutPerMTok: '2' }).expect(200);
      await http().post('/api/ai/providers/GROQ/models').send({ ...body, modelId: 'stub-chat' }).expect(400);
    });

    it('định tuyến: kiểm tra model dự phòng và model đọc ảnh', async () => {
      await http().put('/api/ai/routing').send({ primaryModelId: models['stub-chat'], fallbackModelIds: [models['stub-chat']], visionModelId: null }).expect(400);
      const v = await http().put('/api/ai/routing').send({ primaryModelId: models['stub-chat'], fallbackModelIds: [], visionModelId: models['stub-ratelimit'] }).expect(400);
      expect(v.body.message).toMatch(/vision/);
      const r = (await http().put('/api/ai/routing').send({ primaryModelId: models['stub-ratelimit'], fallbackModelIds: [models['stub-chat']], visionModelId: models['stub-vision'] }).expect(200)).body;
      expect(r.routing).toEqual({ primaryModelId: models['stub-ratelimit'], fallbackModelIds: [models['stub-chat']], visionModelId: models['stub-vision'] });
    });
  });

  describe('Trợ lý AI theo dự án', () => {
    beforeAll(async () => {
      convId = (await http().post('/api/ai/conversations').send({ projectId, title: 'Phân tích hồ sơ mạng' }).expect(201)).body.id;
    });

    it('hỏi đáp: model chính lỗi 429 → tự chuyển model dự phòng; ghi nhật ký cả 2 lần gọi', async () => {
      const r = (await http().post(`/api/ai/conversations/${convId}/messages`).send({ task: 'CHAT', content: 'Dự án này gồm những gì?' }).expect(201)).body;
      expect(r.assistantMessage).toMatchObject({ status: 'OK', role: 'ASSISTANT', providerCode: 'GROQ', modelId: 'stub-chat' });
      expect(r.assistantMessage.content).toContain('STUB trả lời: Dự án này gồm những gì?');
      expect(r.attempts.map((a: { model: string; ok: boolean; errorCode?: string }) => [a.model, a.ok, a.errorCode ?? null])).toEqual([['stub-ratelimit', false, 'RATE_LIMIT'], ['stub-chat', true, null]]);
      const logs = await prisma.aiUsageLog.findMany({ where: { conversationId: convId }, orderBy: { attemptNo: 'asc' } });
      expect(logs.map((l) => [l.status, l.errorCode, l.attemptNo, l.isFallback])).toEqual([['ERROR', 'RATE_LIMIT', 1, false], ['SUCCESS', null, 2, true]]);
      expect(logs[1].inputTokens).toBeGreaterThan(0);
      // Giá tham khảo stub-chat: 1 USD/1M token vào, 2 USD/1M token ra
      expect(logs[1].estimatedCost!.toString()).toBe(((logs[1].inputTokens! * 1 + 50 * 2) / 1e6).toFixed(6).replace(/0+$/, ''));
      // Ngữ cảnh dự án được gửi (nguồn USER_INPUT), không có giá
      const sent = stub.requests.filter((q) => q.path === '/oa/v1/chat/completions').pop()!.raw;
      expect(sent).toContain('Thi công mạng LAN 120 điểm');
      expect(sent).toContain('KHÔNG đưa ra giá vốn');
    });

    it('tài liệu MẬT: bắt buộc xác nhận trước khi gửi ra AI bên ngoài', async () => {
      if (!hasProcessor) return;
      docId = (await http().post(`/api/projects/${projectId}/documents`).field('isConfidential', 'true').field('category', 'CUSTOMER_REQUEST')
        .attach('file', makePdf(['BANG KHOI LUONG - 120 diem mang Cat6, 2 tu rack 42U', '']), { filename: 'Yeu cau mang.pdf', contentType: 'application/pdf' }).expect(201)).body.id;
      const before = await prisma.aiMessage.count({ where: { conversationId: convId } });
      const r = await http().post(`/api/ai/conversations/${convId}/messages`).send({ task: 'CHAT', content: 'Tóm tắt hồ sơ', attachments: [{ documentId: docId, mode: 'TEXT' }] }).expect(409);
      expect(r.body).toMatchObject({ code: 'CONFIDENTIAL_CONFIRM_REQUIRED', providers: ['Groq'] });
      expect(await prisma.aiMessage.count({ where: { conversationId: convId } })).toBe(before);
      const ok = (await http().post(`/api/ai/conversations/${convId}/messages`).send({ task: 'CHAT', content: 'Tóm tắt hồ sơ', attachments: [{ documentId: docId, mode: 'TEXT' }], confirmConfidential: true }).expect(201)).body;
      expect(ok.assistantMessage.content).toContain('đọc được trang 1: BANG KHOI LUONG - 120 diem mang Cat6');
      expect(ok.userMessage.attachments[0]).toMatchObject({ documentId: docId, versionNo: 1, mode: 'TEXT', pages: [1] });
      expect(ok.userMessage.attachments[0].notes.join(' ')).toMatch(/Trang 2 không có lớp chữ/);
      const audit = await prisma.auditLog.findFirst({ where: { entityId: convId, action: 'AI_SEND_CONFIDENTIAL' } });
      expect(audit).not.toBeNull();
    });

    it('phân tích yêu cầu: kết quả có cấu trúc, đánh dấu nguồn; EXTRACTED không có hồ sơ → Chưa xác minh', async () => {
      const noDoc = (await http().post(`/api/ai/conversations/${convId}/messages`).send({ task: 'ANALYZE', content: 'Phân tích yêu cầu' }).expect(201)).body;
      expect(noDoc.assistantMessage.status).toBe('OK');
      const res = noDoc.assistantMessage.result;
      expect(Object.keys(res).sort()).toEqual(['categories', 'missingInfo', 'proposals', 'risks', 'schedule', 'scope', 'summary', 'surveyQuestions']);
      expect(res.summary[0].origin).toBe('UNVERIFIED');
      expect(res.scope[0].origin).toBe('USER_INPUT');
      expect(res.surveyQuestions[0]).toEqual({ text: 'Vị trí đặt tủ rack?', origin: 'UNVERIFIED', source: null });
      expect(noDoc.assistantMessage.content).toContain('Tóm tắt yêu cầu khách hàng');
      if (!hasProcessor) return;
      const withDoc = (await http().post(`/api/ai/conversations/${convId}/messages`).send({ task: 'ANALYZE', content: 'Phân tích hồ sơ', attachments: [{ documentId: docId, mode: 'TEXT', pages: [1] }], confirmConfidential: true }).expect(201)).body;
      expect(withDoc.assistantMessage.result.summary[0]).toMatchObject({ origin: 'EXTRACTED', source: 'trang 1' });
    });

    it('đề xuất BOQ: tạo đề xuất CHỜ DUYỆT, không có giá, bỏ khối lượng không có cơ sở', async () => {
      const r = (await http().post(`/api/ai/conversations/${convId}/messages`).send({ task: 'BOQ_SUGGEST', content: 'Đề xuất hạng mục', ...(hasProcessor ? { attachments: [{ documentId: docId, mode: 'TEXT' }], confirmConfidential: true } : {}) }).expect(201)).body;
      expect(r.assistantMessage.status).toBe('OK');
      expect(r.assistantMessage.result).toMatchObject({ count: 3, rejected: 1 });
      expect(r.suggestions).toHaveLength(3);
      for (const s of r.suggestions) {
        expect(s.status).toBe('PENDING');
        expect(JSON.stringify(s.payload)).not.toMatch(/unitPrice|"cost"|12000/);
      }
      expect(r.suggestions[0].payload).toMatchObject({ name: 'Cáp mạng Cat6 UTP', quantity: null, quantityDropped: true });
      if (hasProcessor) expect(r.suggestions[1].payload).toMatchObject({ name: 'Tủ rack 42U', quantity: '2', quantityBasis: 'Hồ sơ trang 1: 2 tủ rack 42U', origin: 'EXTRACTED' });
      // Chưa có dòng BOQ nào được tạo tự động
      expect(await prisma.boqItem.count({ where: { category: { id: categoryId } } })).toBe(0);
      const list = (await http().get(`/api/ai/suggestions?projectId=${projectId}&status=PENDING`).expect(200)).body;
      expect(list).toHaveLength(3);
    });

    it('duyệt đề xuất → dòng BOQ Nháp, không giá vốn, ghi nguồn AI; khối lượng phải có cơ sở', async () => {
      const [s1, s2, s3] = (await http().get(`/api/ai/suggestions?projectId=${projectId}&status=PENDING`).expect(200)).body as { id: string }[];
      const base = { categoryId, itemType: 'EQUIPMENT', name: 'Tủ rack 42U', description: null, unitName: 'cái' };
      const bad = await http().post(`/api/ai/suggestions/${s2.id}/accept`).send({ ...base, quantity: '2', quantityBasis: null }).expect(400);
      expect(bad.body.errors?.[0]?.message ?? bad.body.message).toMatch(/cơ sở/);
      const ok = (await http().post(`/api/ai/suggestions/${s2.id}/accept`).send({ ...base, quantity: '2', quantityBasis: 'Đếm trên hồ sơ trang 1' }).expect(201)).body;
      expect(ok.suggestion).toMatchObject({ status: 'ACCEPTED', boqItemId: ok.item.id });
      expect(ok.item).toMatchObject({ sourceType: 'AI_SUGGESTION', costSource: 'NONE', unitCost: null, costAmount: null, quantity: '2', status: 'DRAFT' });
      const src = await prisma.boqItemSource.findFirstOrThrow({ where: { itemId: ok.item.id } });
      expect(src).toMatchObject({ sourceType: 'AI_SUGGESTION', verificationStatus: 'USER_CONFIRMED' });
      expect(src.note).toMatch(/Cơ sở khối lượng: Đếm trên hồ sơ trang 1/);
      await http().post(`/api/ai/suggestions/${s2.id}/accept`).send({ ...base, quantity: null, quantityBasis: null }).expect(409);
      // Không ghi khối lượng: dòng BOQ chưa có khối lượng
      const noQty = (await http().post(`/api/ai/suggestions/${s1.id}/accept`).send({ ...base, itemType: 'MATERIAL', name: 'Cáp mạng Cat6 UTP', unitName: 'm', quantity: null, quantityBasis: null }).expect(201)).body;
      expect(noQty.item.quantity).toBeNull();
      const rej = (await http().post(`/api/ai/suggestions/${s3.id}/reject`).send({ note: 'Đã có trong gói thầu khác' }).expect(201)).body;
      expect(rej).toMatchObject({ status: 'REJECTED', decisionNote: 'Đã có trong gói thầu khác' });
      await http().post(`/api/ai/suggestions/${s3.id}/reject`).send({ note: null }).expect(409);
      const audits = await prisma.auditLog.findMany({ where: { entityType: 'ai_suggestion' } });
      expect(audits.map((a) => a.action).sort()).toEqual(['ACCEPT', 'ACCEPT', 'REJECT']);
    });

    it('chế độ ảnh trang: dùng model đọc ảnh (vision)', async () => {
      if (!hasProcessor) return;
      const r = (await http().post(`/api/ai/conversations/${convId}/messages`).send({ task: 'CHAT', content: 'Đọc bản vẽ', attachments: [{ documentId: docId, mode: 'IMAGE', pages: [2] }], confirmConfidential: true }).expect(201)).body;
      expect(r.assistantMessage).toMatchObject({ status: 'OK', modelId: 'stub-vision' });
      expect(r.assistantMessage.content).toContain('nhận 1 ảnh');
      const sent = stub.requests.filter((q) => q.path === '/oa/v1/chat/completions').pop()!.body as { messages: { content: unknown }[] };
      expect(JSON.stringify(sent)).toContain('data:image/png;base64,iVBOR');
      // Ảnh JPG/PNG tải lên cũng gửi dạng ảnh
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
      await http().post(`/api/projects/${projectId}/documents`).attach('file', png, { filename: 'anh-hien-truong.png', contentType: 'image/png' }).expect(201);
      imgDocId = ((await http().get(`/api/projects/${projectId}/documents`).expect(200)).body as { id: string; title: string }[]).find((d) => /anh-hien-truong/.test(d.title))!.id;
      const r2 = (await http().post(`/api/ai/conversations/${convId}/messages`).send({ task: 'CHAT', content: 'Ảnh hiện trường', attachments: [{ documentId: imgDocId, mode: 'TEXT' }] }).expect(201)).body;
      expect(r2.userMessage.attachments[0].mode).toBe('IMAGE');
      expect(r2.assistantMessage.modelId).toBe('stub-vision');
    });

    it('file không hỗ trợ và trang không có chữ báo lỗi rõ ràng', async () => {
      if (!hasProcessor) return;
      const r = await http().post(`/api/ai/conversations/${convId}/messages`).send({ task: 'CHAT', content: 'x', attachments: [{ documentId: docId, mode: 'TEXT', pages: [2] }], confirmConfidential: true }).expect(400);
      expect(r.body.message).toMatch(/không trích được chữ/);
    });

    it('vượt hạn mức token/tháng: chặn (nếu cấu hình chặn) hoặc chỉ cảnh báo', async () => {
      await http().put('/api/ai/providers/GROQ').send({ enabled: true, baseUrl: `${stub.base}/oa/v1`, monthlyTokenLimit: 1, blockOverLimit: true }).expect(200);
      const r = (await http().post(`/api/ai/conversations/${convId}/messages`).send({ task: 'CHAT', content: 'Còn gọi được không?' }).expect(201)).body;
      expect(r.assistantMessage.status).toBe('ERROR');
      expect(r.assistantMessage.errorMessage).toMatch(/Vượt hạn mức/);
      const blocked = await prisma.aiUsageLog.findMany({ where: { conversationId: convId, errorCode: 'OVER_LIMIT' } });
      expect(blocked.length).toBe(2);
      const prov = (await http().get('/api/ai/providers').expect(200)).body.providers.find((p: { code: string }) => p.code === 'GROQ');
      expect(prov.overLimit).toBe(true);
      await http().put('/api/ai/providers/GROQ').send({ enabled: true, baseUrl: `${stub.base}/oa/v1`, monthlyTokenLimit: 1, blockOverLimit: false }).expect(200);
      const w = (await http().post(`/api/ai/conversations/${convId}/messages`).send({ task: 'CHAT', content: 'Lần nữa' }).expect(201)).body;
      expect(w.assistantMessage.status).toBe('OK');
      expect(w.warnings[0]).toMatch(/vượt hạn mức/);
      await http().put('/api/ai/providers/GROQ').send({ enabled: true, baseUrl: `${stub.base}/oa/v1`, monthlyTokenLimit: null, blockOverLimit: false }).expect(200);
    });

    it('nhật ký sử dụng & thống kê tháng; không chứa API Key', async () => {
      const u = (await http().get(`/api/ai/usage?projectId=${projectId}`).expect(200)).body;
      expect(u.logs.length).toBeGreaterThan(5);
      const groq = u.summary.filter((s: { providerCode: string }) => s.providerCode === 'GROQ');
      expect(groq.map((s: { status: string }) => s.status).sort()).toEqual(['ERROR', 'SUCCESS']);
      expect(JSON.stringify(u)).not.toContain(GROQ_KEY);
      const conv = (await http().get(`/api/ai/conversations/${convId}`).expect(200)).body;
      expect(JSON.stringify(conv)).not.toContain(GROQ_KEY);
      expect(conv.suggestions).toHaveLength(3);
    });

    it('nhật ký AI và tin nhắn không sửa/xóa được (append-only)', async () => {
      await expect(prisma.$executeRawUnsafe(`UPDATE ai_usage_logs SET latency_ms = 0`)).rejects.toThrow();
      await expect(prisma.$executeRawUnsafe(`DELETE FROM ai_messages WHERE conversation_id = '${convId}'`)).rejects.toThrow();
    });

    it('chưa chọn model / provider tắt → báo rõ, không gọi AI', async () => {
      await http().put('/api/ai/routing').send({ primaryModelId: null, fallbackModelIds: [], visionModelId: null }).expect(200);
      const r = (await http().post(`/api/ai/conversations/${convId}/messages`).send({ task: 'CHAT', content: 'x' }).expect(201)).body;
      expect(r.assistantMessage.status).toBe('ERROR');
      expect(r.assistantMessage.errorMessage).toMatch(/Chưa chọn model/);
      await http().put('/api/ai/routing').send({ primaryModelId: models['stub-chat'], fallbackModelIds: [], visionModelId: models['stub-vision'] }).expect(200);
    });

    it('xóa hội thoại cần xác nhận (xóa mềm)', async () => {
      await http().delete(`/api/ai/conversations/${convId}`).expect(400);
      await http().delete(`/api/ai/conversations/${convId}?confirm=true`).expect(200);
      await http().get(`/api/ai/conversations/${convId}`).expect(404);
      expect(await prisma.aiMessage.count({ where: { conversationId: convId } })).toBeGreaterThan(0);
    });
  });

  describe('Anthropic Claude (Sprint 9b, máy chủ giả lập)', () => {
    const an: Record<string, string> = {};
    let anConv: string;

    it('key sai → lỗi xác thực, không lộ key; key đúng → lấy danh sách model (SDK chính thức)', async () => {
      await http().put('/api/ai/providers/ANTHROPIC/key').send({ apiKey: 'sk-ant-wrong-key-777' }).expect(200);
      await http().put('/api/ai/providers/ANTHROPIC').send({ enabled: true, baseUrl: `${stub.base}/an`, monthlyTokenLimit: null, blockOverLimit: false }).expect(200);
      const bad = (await http().post('/api/ai/providers/ANTHROPIC/test').expect(201)).body;
      expect(bad.ok).toBe(false);
      expect(bad.message).toMatch(/API Key|xác thực/);
      expect(bad.message).not.toContain('sk-ant-wrong-key-777');
      await http().put('/api/ai/providers/ANTHROPIC/key').send({ apiKey: GROQ_KEY }).expect(200);
      expect((await http().post('/api/ai/providers/ANTHROPIC/test').expect(201)).body).toMatchObject({ ok: true, models: 4 });
      const q = stub.requests.filter((x) => x.path.startsWith('/an/v1/models')).pop()!;
      expect(q.headers.authorization).toBe(`Bearer ${GROQ_KEY}`);
      expect(q.headers['anthropic-version']).toBeTruthy();
      expect(q.path).not.toContain(GROQ_KEY);
      const p = (await http().get('/api/ai/providers').expect(200)).body.providers.find((x: { code: string }) => x.code === 'ANTHROPIC');
      expect(p).toMatchObject({ name: 'Anthropic Claude', hasApiKey: true, lastTestOk: true });
      for (const m of p.models) {
        // Không tự gán năng lực đọc ảnh — người dùng phải tự xác nhận
        expect(m).toMatchObject({ source: 'PROVIDER_LIST', supportsVision: false });
        an[m.modelId] = m.id;
      }
      expect(p.models.find((m: { modelId: string }) => m.modelId === 'stub-chat')).toMatchObject({ displayName: 'Stub stub-chat', contextWindow: 200000 });
    });

    it('hỏi đáp qua Claude: 429 → chuyển model dự phòng; không gửi temperature; ghi nhật ký', async () => {
      await http().put('/api/ai/routing').send({ primaryModelId: an['stub-ratelimit'], fallbackModelIds: [an['stub-chat']], visionModelId: null }).expect(200);
      anConv = (await http().post('/api/ai/conversations').send({ projectId, title: 'Hỏi Claude' }).expect(201)).body.id;
      const r = (await http().post(`/api/ai/conversations/${anConv}/messages`).send({ task: 'CHAT', content: 'Dự án này gồm những gì?' }).expect(201)).body;
      expect(r.assistantMessage).toMatchObject({ status: 'OK', providerCode: 'ANTHROPIC', modelId: 'stub-chat' });
      expect(r.assistantMessage.content).toContain('STUB trả lời: Dự án này gồm những gì?');
      expect(r.attempts.map((a: { model: string; ok: boolean; errorCode?: string }) => [a.model, a.ok, a.errorCode ?? null])).toEqual([['stub-ratelimit', false, 'RATE_LIMIT'], ['stub-chat', true, null]]);
      const sent = stub.requests.filter((q) => q.path === '/an/v1/messages').pop()!;
      const body = sent.body as { temperature?: number; max_tokens: number; system: string; model: string };
      expect(body.temperature).toBeUndefined();
      expect(body.max_tokens).toBeGreaterThanOrEqual(16000);
      expect(body.system).toContain('KHÔNG đưa ra giá vốn');
      expect(sent.headers.authorization).toBe(`Bearer ${GROQ_KEY}`);
      const logs = await prisma.aiUsageLog.findMany({ where: { conversationId: anConv }, orderBy: { attemptNo: 'asc' } });
      expect(logs.map((l) => [l.providerCode, l.status, l.errorCode])).toEqual([['ANTHROPIC', 'ERROR', 'RATE_LIMIT'], ['ANTHROPIC', 'SUCCESS', null]]);
      expect(logs[1].inputTokens).toBeGreaterThan(0);
      expect(logs[1].outputTokens).toBe(30);
    });

    it('phân tích yêu cầu (JSON) qua Claude trả kết quả có cấu trúc', async () => {
      await http().put('/api/ai/routing').send({ primaryModelId: an['stub-chat'], fallbackModelIds: [], visionModelId: null }).expect(200);
      const r = (await http().post(`/api/ai/conversations/${anConv}/messages`).send({ task: 'ANALYZE', content: 'Phân tích yêu cầu' }).expect(201)).body;
      expect(r.assistantMessage.status).toBe('OK');
      expect(Object.keys(r.assistantMessage.result)).toContain('summary');
    });

    it('hết credit → báo rõ hết hạn mức, không lộ key', async () => {
      await http().put('/api/ai/routing').send({ primaryModelId: an['stub-quota'], fallbackModelIds: [], visionModelId: null }).expect(200);
      const r = (await http().post(`/api/ai/conversations/${anConv}/messages`).send({ task: 'CHAT', content: 'x' }).expect(201)).body;
      expect(r.assistantMessage.status).toBe('ERROR');
      expect(r.attempts[0].errorCode).toBe('QUOTA');
      expect(JSON.stringify(r)).not.toContain(GROQ_KEY);
    });

    it('Claude từ chối (refusal) → báo lỗi rõ, không coi là câu trả lời', async () => {
      await http().post('/api/ai/providers/ANTHROPIC/models').send({ modelId: 'stub-refusal', displayName: 'Stub refusal', supportsVision: false, supportsJson: true, supportsReasoning: true, contextWindow: 200000, priceInPerMTok: null, priceOutPerMTok: null, capabilityVerified: false, isActive: true }).expect(201);
      const p = (await http().get('/api/ai/providers').expect(200)).body.providers.find((x: { code: string }) => x.code === 'ANTHROPIC');
      const refusal = p.models.find((m: { modelId: string }) => m.modelId === 'stub-refusal').id;
      await http().put('/api/ai/routing').send({ primaryModelId: refusal, fallbackModelIds: [], visionModelId: null }).expect(200);
      const r = (await http().post(`/api/ai/conversations/${anConv}/messages`).send({ task: 'CHAT', content: 'x' }).expect(201)).body;
      expect(r.assistantMessage.status).toBe('ERROR');
      expect(r.assistantMessage.errorMessage).toMatch(/từ chối/);
      await http().put('/api/ai/routing').send({ primaryModelId: null, fallbackModelIds: [], visionModelId: null }).expect(200);
      await http().put('/api/ai/providers/ANTHROPIC').send({ enabled: false, baseUrl: `${stub.base}/an`, monthlyTokenLimit: null, blockOverLimit: false }).expect(200);
    });
  });
});
