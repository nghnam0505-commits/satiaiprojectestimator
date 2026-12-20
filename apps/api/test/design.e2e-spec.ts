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

interface Stub { base: string; requests: { path: string; raw: string }[]; close: () => Promise<void> }

/**
 * Sprint 7 – Đơn giá nhân công, phương án thiết kế (Module 05), xuất 11.1 / 11.5, OCR.
 * AI dùng máy chủ GIẢ LẬP (test/ai-stub-server.js). OCR cần document-processor có Tesseract.
 */
const repoRoot = path.resolve(__dirname, '..', '..', '..');
const hasProcessor = !!process.env.DOCUMENT_PROCESSOR_URL_TEST;
const KEY = 'sk-stub-key-0007';

describe('Sprint 7 – Đơn giá nhân công, phương án thiết kế, OCR', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let stub: Stub;
  let storageRoot: string;
  let projectId: string;
  let netDisc: string;
  let elecDisc: string;
  let netCat: string;
  let elecCat: string;
  const http = () => authed(app.getHttpServer());
  const base = () => `/api/projects/${projectId}`;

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
    stub = await startStub(0, KEY);
    const { AppModule } = await import('../src/app.module');
    const { configureApp } = await import('../src/bootstrap');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_TEST } } });

    // Cấu hình AI giả lập (key mã hóa bằng APP_ENCRYPTION_KEY của lần chạy này)
    for (const code of ['GEMINI', 'OLLAMA', 'OPENAI', 'ANTHROPIC']) {
      const p = await prisma.aiProvider.findUnique({ where: { code: code as never } });
      if (p?.enabled) await prisma.aiProvider.update({ where: { code: code as never }, data: { enabled: false } });
    }
    await http().put('/api/ai/providers/GROQ/key').send({ apiKey: KEY }).expect(200);
    await http().put('/api/ai/providers/GROQ').send({ enabled: true, baseUrl: `${stub.base}/oa/v1`, monthlyTokenLimit: null, blockOverLimit: false }).expect(200);
    expect((await http().post('/api/ai/providers/GROQ/test').expect(201)).body.ok).toBe(true);
    const groq = (await http().get('/api/ai/providers').expect(200)).body.providers.find((p: { code: string }) => p.code === 'GROQ');
    const chat = groq.models.find((m: { modelId: string }) => m.modelId === 'stub-chat').id;
    await http().put('/api/ai/routing').send({ primaryModelId: chat, fallbackModelIds: [], visionModelId: null }).expect(200);

    projectId = (await http().post('/api/projects').send({ name: 'Văn phòng 2 tầng (MẪU S7)', scopeOfWork: 'Mạng LAN và cấp điện' }).expect(201)).body.id;
    await http().post(`${base()}/boq`).send({}).expect(201);
    const ds = (await http().get('/api/disciplines').expect(200)).body as { id: string; code: string }[];
    netDisc = ds.find((d) => d.code === 'NETWORK_IT')!.id;
    elecDisc = ds.find((d) => d.code === 'ELECTRICAL')!.id;
    netCat = (await http().post(`${base()}/boq/categories`).send({ disciplineId: netDisc, name: 'Mạng (từ phương án)' }).expect(201)).body.id;
    elecCat = (await http().post(`${base()}/boq/categories`).send({ disciplineId: elecDisc, name: 'Điện' }).expect(201)).body.id;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await app?.close();
    await stub?.close();
    fs.rmSync(storageRoot, { recursive: true, force: true });
  });

  // ───────── Đơn giá nhân công ─────────
  describe('Thư viện đơn giá nhân công', () => {
    let v1: string;
    let itemId: string;
    const rate = { code: 'nc-dien-35', name: 'Thợ điện bậc 3.5/7', trade: 'Điện', unit: 'công', rate: '450000', referenceSource: 'Báo giá đội thi công (MẪU kiểm thử)', effectiveFrom: '2026-12-01' };

    it('bắt buộc nguồn tham chiếu; mã chuẩn hóa IN HOA; mã trùng → 409', async () => {
      await http().post('/api/labor-rates').send({ ...rate, referenceSource: '' }).expect(400);
      const r = (await http().post('/api/labor-rates').send(rate).expect(201)).body;
      expect(r).toMatchObject({ code: 'NC-DIEN-35', version: 1, rate: '450000', confirmedAt: null, isActive: true });
      v1 = r.id;
      await http().post('/api/labor-rates').send(rate).expect(409);
    });

    it('chưa xác nhận → không dùng được trong BOQ; xác nhận cần tên người', async () => {
      const item = { categoryId: elecCat, itemType: 'LABOR', name: 'Nhân công đi dây', unitName: 'công', formulaType: 'MANUAL', formulaParams: { quantity: '10' }, costSource: 'LABOR_RATE', laborRateId: v1 };
      expect((await http().post(`${base()}/boq/items`).send(item).expect(400)).body.message).toMatch(/chưa được xác nhận/);
      await http().post(`/api/labor-rates/${v1}/confirm`).send({ confirmedBy: '' }).expect(400);
      await http().post(`/api/labor-rates/${v1}/confirm`).send({ confirmedBy: 'KS. Kiểm thử' }).expect(201);
      await http().post(`/api/labor-rates/${v1}/confirm`).send({ confirmedBy: 'KS. Kiểm thử' }).expect(409);
      await http().post(`${base()}/boq/items`).send({ ...item, unitName: 'm' }).expect(400);
      const created = (await http().post(`${base()}/boq/items`).send(item).expect(201)).body;
      expect(created).toMatchObject({ costSource: 'LABOR_RATE', laborRateId: v1, unitCost: '450000', costAmount: '4500000' });
      expect(created.costNote).toContain('NC-DIEN-35 v1');
      itemId = created.id;
    });

    it('phiên bản mới không ghi đè; BOQ chỉ chuyển sang khi phiên bản mới đã xác nhận', async () => {
      const v2 = (await http().post(`/api/labor-rates/${v1}/new-version`).send({ ...rate, rate: '500000' }).expect(201)).body;
      expect(v2).toMatchObject({ version: 2, rate: '500000', confirmedAt: null });
      const all = (await http().get('/api/labor-rates?includeInactive=true').expect(200)).body as { id: string; version: number; isActive: boolean; rate: string }[];
      expect(all.filter((x) => x.version <= 2 && [v1, v2.id].includes(x.id)).map((x) => [x.version, x.isActive, x.rate])).toEqual([[2, true, '500000'], [1, false, '450000']]);
      // v2 chưa xác nhận → không có phiên bản hợp lệ → dòng giữ nguyên, báo thiếu
      const r1 = (await http().post(`${base()}/boq/refresh-costs`).send({}).expect(201)).body;
      expect(r1.missing).toContain((await prisma.boqItem.findUniqueOrThrow({ where: { id: itemId } })).code);
      await http().post(`/api/labor-rates/${v2.id}/confirm`).send({ confirmedBy: 'KS. Kiểm thử' }).expect(201);
      const r2 = (await http().post(`${base()}/boq/refresh-costs`).send({}).expect(201)).body;
      expect(r2.changed).toBeGreaterThanOrEqual(1);
      const it2 = await prisma.boqItem.findUniqueOrThrow({ where: { id: itemId } });
      expect([it2.unitCost!.toString(), it2.costAmount!.toString(), it2.laborRateId]).toEqual(['500000', '5000000', v2.id]);
    });

    it('CSDL chặn sửa đơn giá / xóa (lịch sử giá không bị ghi đè)', async () => {
      await expect(prisma.$executeRawUnsafe(`UPDATE labor_rates SET rate = 1 WHERE id = '${v1}'`)).rejects.toThrow();
      await expect(prisma.$executeRawUnsafe(`DELETE FROM labor_rates WHERE id = '${v1}'`)).rejects.toThrow();
      await expect(prisma.$executeRawUnsafe(`UPDATE labor_rates SET rate = -5 WHERE id = '${v1}'`)).rejects.toThrow();
    });
  });

  // ───────── Phương án thiết kế ─────────
  describe('Phương án thiết kế (Module 05)', () => {
    let manual: { id: string; version: number };
    let draft: { id: string; version: number };

    it('tạo thủ công: mã PA-NN, chờ duyệt; bộ môn điện luôn có dòng “kỹ sư phải kiểm tra”', async () => {
      await http().post(`${base()}/design-options`).send({ disciplineId: elecDisc, title: '' }).expect(400);
      const o = (await http().post(`${base()}/design-options`).send({ disciplineId: elecDisc, title: 'Cấp điện văn phòng' }).expect(201)).body;
      expect(o).toMatchObject({ code: 'PA-01', status: 'PENDING_REVIEW', currentRevisionNo: 1, version: 1 });
      expect(o.revisions[0]).toMatchObject({ revisionNo: 1, source: 'USER' });
      expect(o.revisions[0].content.engineeringChecks[0].text).toMatch(/tiết diện dây.*sụt áp.*tiếp địa/);
      manual = o;
    });

    it('AI soạn nháp: chuẩn hóa, bỏ giá, bỏ khối lượng không cơ sở, “Lấy từ hồ sơ” khi không có hồ sơ → Chưa xác minh', async () => {
      const r = (await http().post(`${base()}/design-options/ai-draft`).send({ disciplineId: netDisc, title: 'Mạng LAN 2 tầng', instructions: 'Đề xuất phương án mạng' }).expect(201)).body;
      expect(r.rejected).toBe(1); // 1 hạng mục không tên
      expect(r.quantityDropped).toBe(1);
      const o = r.option;
      expect(o).toMatchObject({ code: 'PA-02', status: 'AI_DRAFT' });
      const rev = o.revisions[0];
      expect(rev).toMatchObject({ source: 'AI', providerCode: 'GROQ', modelId: 'stub-chat' });
      expect(rev.usageLogId).toBeTruthy();
      const c = rev.content;
      expect(JSON.stringify(c)).not.toMatch(/unitPrice|"cost"|12000/);
      expect(c.items.map((i: { name: string; quantity: string | null }) => [i.name, i.quantity])).toEqual([['Cáp mạng Cat6 UTP', null], ['Tủ rack 42U', '2']]);
      expect(c.requirements[0].origin).toBe('UNVERIFIED');
      expect(c.solution[1]).toEqual({ text: 'Chuỗi thay cho đối tượng', origin: 'UNVERIFIED', source: null });
      expect(c.schedule.map((s: { durationDays: number | null }) => s.durationDays)).toEqual([5, 3, null]); // -1 ngày → chưa xác định
      expect(c.engineeringChecks).toEqual([]); // mạng LAN thuần: không có nội dung điện
      const sent = stub.requests.filter((q) => q.path === '/oa/v1/chat/completions').pop()!.raw;
      expect(sent).toContain('BỘ MÔN CẦN SOẠN PHƯƠNG ÁN: NETWORK_IT');
      expect(sent).toContain('KHÔNG ghi giá');
      const log = await prisma.aiUsageLog.findUniqueOrThrow({ where: { id: rev.usageLogId } });
      expect(log.task).toBe('DESIGN');
      draft = o;
    });

    it('AI soạn nháp bộ môn điện → tự thêm dòng kỹ sư kiểm tra', async () => {
      const o = (await http().post(`${base()}/design-options/ai-draft`).send({ disciplineId: elecDisc, title: 'Điện (AI)', instructions: 'Cấp điện ổ cắm' }).expect(201)).body.option;
      expect(o.revisions[0].content.engineeringChecks[0]).toMatchObject({ origin: 'INFERRED', source: 'Quy tắc hệ thống' });
      await http().delete(`${base()}/design-options/${o.id}`).expect(400);
      await http().delete(`${base()}/design-options/${o.id}?confirm=true`).expect(200);
      const list = (await http().get(`${base()}/design-options`).expect(200)).body as { id: string }[];
      expect(list.map((x) => x.id)).not.toContain(o.id);
    });

    it('AI trả sai định dạng → 422, không tạo phương án', async () => {
      const before = await prisma.designOption.count({ where: { projectId } });
      const r = await http().post(`${base()}/design-options/ai-draft`).send({ disciplineId: netDisc, title: 'X', instructions: 'SAI_DINH_DANG' }).expect(422);
      expect(r.body.message).toMatch(/sai định dạng/);
      expect(await prisma.designOption.count({ where: { projectId } })).toBe(before);
    });

    it('bản nháp AI phải được gửi duyệt trước; không duyệt cần lý do; sai version → 409', async () => {
      await http().post(`${base()}/design-options/${draft.id}/decision`).send({ expectedVersion: 1, decision: 'APPROVE', approverName: 'Trưởng phòng KT' }).expect(400);
      await http().post(`${base()}/design-options/${draft.id}/submit`).send({ expectedVersion: 99 }).expect(409);
      const s = (await http().post(`${base()}/design-options/${draft.id}/submit`).send({ expectedVersion: 1 }).expect(201)).body;
      expect(s).toMatchObject({ status: 'PENDING_REVIEW', version: 2 });
      await http().post(`${base()}/design-options/${draft.id}/decision`).send({ expectedVersion: 2, decision: 'REJECT', approverName: 'Trưởng phòng KT' }).expect(400);
      const rj = (await http().post(`${base()}/design-options/${draft.id}/decision`).send({ expectedVersion: 2, decision: 'REJECT', approverName: 'Trưởng phòng KT', note: 'Thiếu khối lượng cáp' }).expect(201)).body;
      expect(rj).toMatchObject({ status: 'REJECTED', version: 3, approvedRevisionNo: null });
      expect(rj.approvals[0]).toMatchObject({ action: 'REJECT', approverName: 'Trưởng phòng KT', note: 'Thiếu khối lượng cáp', revisionNo: 1 });
    });

    it('kế hoạch thi công khi chưa có phương án duyệt → 400', async () => {
      const r = await http().post(`${base()}/construction-plan/export`).send({ format: 'PDF' }).expect(400);
      expect(r.body.message).toMatch(/Chưa có phương án/);
    });

    it('sửa → phiên bản mới (R1 giữ nguyên), chờ duyệt; duyệt ghi tên người duyệt', async () => {
      const o = (await http().get(`${base()}/design-options/${draft.id}`).expect(200)).body;
      const content = { ...o.revisions[0].content, items: [{ ...o.revisions[0].content.items[0], quantity: '2400', quantityBasis: 'Bóc từ bản vẽ mặt bằng (MẪU)', origin: 'USER_INPUT' }, o.revisions[0].content.items[1]] };
      await http().put(`${base()}/design-options/${draft.id}`).send({ expectedVersion: 1, content }).expect(409);
      const r2 = (await http().put(`${base()}/design-options/${draft.id}`).send({ expectedVersion: 3, content, note: 'Bổ sung khối lượng' }).expect(200)).body;
      expect(r2).toMatchObject({ status: 'PENDING_REVIEW', currentRevisionNo: 2 });
      expect(r2.revisions.map((r: { revisionNo: number; source: string }) => [r.revisionNo, r.source])).toEqual([[2, 'USER'], [1, 'AI']]);
      expect(r2.revisions[1].content.items[0].quantity).toBeNull();
      const ap = (await http().post(`${base()}/design-options/${draft.id}/decision`).send({ expectedVersion: r2.version, decision: 'APPROVE', approverName: 'Trưởng phòng KT' }).expect(201)).body;
      expect(ap).toMatchObject({ status: 'APPROVED', approvedRevisionNo: 2 });
      draft = ap;
    });

    it('CSDL: lịch sử phiên bản và duyệt chỉ ghi thêm', async () => {
      await expect(prisma.$executeRawUnsafe(`UPDATE design_revisions SET note = 'x' WHERE option_id = '${draft.id}'`)).rejects.toThrow();
      await expect(prisma.$executeRawUnsafe(`DELETE FROM design_approvals WHERE option_id = '${draft.id}'`)).rejects.toThrow();
    });

    it('chuyển sang BOQ: đúng bộ môn, khối lượng phải có cơ sở, không có giá vốn, nguồn DESIGN, chỉ 1 lần mỗi phiên bản', async () => {
      const url = `${base()}/design-options/${draft.id}/to-boq`;
      await http().post(`${base()}/design-options/${manual.id}/to-boq`).send({ expectedVersion: manual.version, categoryId: elecCat, items: [{ index: 0, quantity: null }] }).expect(400);
      expect((await http().post(url).send({ expectedVersion: draft.version, categoryId: elecCat, items: [{ index: 0, quantity: null }] }).expect(400)).body.message).toMatch(/không thuộc bộ môn/);
      await http().post(url).send({ expectedVersion: draft.version, categoryId: netCat, items: [{ index: 0, quantity: '2400' }] }).expect(400);
      await http().post(url).send({ expectedVersion: draft.version, categoryId: netCat, items: [{ index: 5, quantity: null }] }).expect(400);
      expect(await prisma.boqItem.count({ where: { sourceType: 'DESIGN' } })).toBe(0);
      const r = (await http().post(url).send({ expectedVersion: draft.version, categoryId: netCat, items: [{ index: 0, quantity: '2400', quantityBasis: 'Bóc từ bản vẽ mặt bằng (MẪU)' }, { index: 1, quantity: null }] }).expect(201)).body;
      expect(r.items).toHaveLength(2);
      for (const i of r.items) expect(i).toMatchObject({ sourceType: 'DESIGN', costSource: 'NONE', unitCost: null, costAmount: null, status: 'DRAFT' });
      expect(r.items.map((i: { quantity: string | null }) => i.quantity)).toEqual(['2400', null]);
      const src = await prisma.boqItemSource.findMany({ where: { itemId: { in: r.items.map((i: { id: string }) => i.id) } } });
      expect(src.map((s) => [s.sourceType, s.reference])).toEqual([['DESIGN', 'Phương án PA-02 R2'], ['DESIGN', 'Phương án PA-02 R2']]);
      expect(r.option).toMatchObject({ transferredRevisionNo: 2 });
      expect(r.option.approvals[0]).toMatchObject({ action: 'TRANSFER_BOQ', revisionNo: 2 });
      await http().post(url).send({ expectedVersion: r.option.version, categoryId: netCat, items: [{ index: 1, quantity: null }] }).expect(409);
      draft = r.option;
    });

    it('xuất 11.1 thuyết minh kỹ thuật (đã duyệt / bản nháp) và 11.5 kế hoạch thi công', async () => {
      for (const format of ['DOCX', 'PDF', 'XLSX']) {
        const l = (await http().post(`${base()}/design-options/${draft.id}/export`).send({ format }).expect(201)).body;
        expect(l).toMatchObject({ docType: 'TECHNICAL_PROPOSAL', format, refRevisionNo: 2 });
        expect(l.fileName).toMatch(/^ThuyetMinhKyThuat_.*_PA-02_R2_/);
        const d = await http().get(`/api${l.downloadPath}`).expect(200);
        expect(Number(d.headers['content-length'])).toBeGreaterThan(1000);
      }
      const old = (await http().post(`${base()}/design-options/${draft.id}/export`).send({ format: 'PDF', revisionNo: 1 }).expect(201)).body;
      expect(old.refRevisionNo).toBe(1);
      await http().post(`${base()}/design-options/${draft.id}/export`).send({ format: 'PDF', revisionNo: 9 }).expect(404);
      await http().post(`${base()}/design-options/${manual.id}/export`).send({ format: 'DOCX' }).expect(201);
      const plan = (await http().post(`${base()}/construction-plan/export`).send({ format: 'DOCX' }).expect(201)).body;
      expect(plan).toMatchObject({ docType: 'CONSTRUCTION_PLAN', refId: projectId });
      const ls = (await http().get(`/api/exports?projectId=${projectId}&docType=CONSTRUCTION_PLAN`).expect(200)).body;
      expect(ls).toHaveLength(1);
    });

    it('sửa sau khi duyệt → quay về chờ duyệt, không chuyển BOQ được nữa', async () => {
      const o = (await http().get(`${base()}/design-options/${draft.id}`).expect(200)).body;
      const r3 = (await http().put(`${base()}/design-options/${draft.id}`).send({ expectedVersion: o.version, content: o.revisions[0].content }).expect(200)).body;
      expect(r3).toMatchObject({ status: 'PENDING_REVIEW', currentRevisionNo: 3, approvedRevisionNo: 2 });
      await http().post(`${base()}/design-options/${draft.id}/to-boq`).send({ expectedVersion: r3.version, categoryId: netCat, items: [{ index: 1, quantity: null }] }).expect(400);
      const audits = await prisma.auditLog.findMany({ where: { entityType: 'design_option', entityId: draft.id }, orderBy: { createdAt: 'asc' } });
      expect(audits.map((a) => a.action)).toEqual(['AI_DRAFT', 'SUBMIT', 'REJECT', 'REVISE', 'APPROVE', 'TRANSFER_BOQ', 'REVISE']);
    });
  });

  // ───────── OCR ─────────
  describe('OCR (Tesseract, chạy cục bộ)', () => {
    let imgId: string;

    it('OCR ảnh tài liệu: trả chữ + độ tin cậy', async () => {
      if (!hasProcessor) return;
      const health = await fetch(`${process.env.DOCUMENT_PROCESSOR_URL_TEST}/health`).then((r) => r.json() as Promise<{ capabilities: Record<string, boolean> }>);
      if (!health.capabilities.pdf_ocr) return;
      const png = fs.readFileSync(path.join(__dirname, 'fixtures', 'ocr-sample.png'));
      imgId = (await http().post(`${base()}/documents`).field('isConfidential', 'false').field('category', 'DRAWING').attach('file', png, { filename: 'ban-ve-scan.png', contentType: 'image/png' }).expect(201)).body.id;
      const r = (await http().post(`${base()}/documents/${imgId}/versions/1/ocr`).send({}).expect(201)).body;
      expect(r.data.ocr).toBe(true);
      expect(r.data.pages[0].text).toMatch(/RACK 42U/);
      expect(r.data.pages[0].mean_confidence).toBeGreaterThan(50);
      await http().post(`${base()}/documents/${imgId}/versions/1/ocr`).send({ pages: Array.from({ length: 11 }, (_, i) => i + 1) }).expect(400);
    });

    it('AI soạn nháp dùng chữ OCR (không cần model vision): ghi rõ là OCR, giữ nguồn “Lấy từ hồ sơ”', async () => {
      if (!imgId) return;
      const r = (await http().post(`${base()}/design-options/ai-draft`).send({ disciplineId: netDisc, title: 'Mạng theo bản vẽ scan', instructions: 'Theo bản vẽ', attachments: [{ documentId: imgId, mode: 'OCR' }] }).expect(201)).body;
      const sent = stub.requests.filter((q) => q.path === '/oa/v1/chat/completions').pop()!.raw;
      expect(sent).toContain('Tài liệu (OCR): ban-ve-scan.png');
      expect(sent).toMatch(/OCR, độ tin cậy \d+(\.\d)?%, cần kiểm tra/);
      expect(sent).not.toContain('image_url');
      const rev = r.option.revisions[0];
      expect(rev.content.requirements[0].origin).toBe('EXTRACTED');
      expect(rev.attachments[0]).toMatchObject({ documentId: imgId, mode: 'OCR', pages: [1] });
      expect(rev.attachments[0].notes.join(' ')).toMatch(/OCR – có thể sai/);
    });
  });
});
