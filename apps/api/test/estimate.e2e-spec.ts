import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { authed } from './auth-helper';
import { resetEnvCache } from '../src/config/env';

const repoRoot = path.resolve(__dirname, '..', '..', '..');
let storageRoot: string;

async function createApp(): Promise<INestApplication> {
  const { AppModule } = await import('../src/app.module');
  const { configureApp } = await import('../src/bootstrap');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}

/** Tìm mọi khóa (đệ quy) có tên chứa từ cấm – dùng kiểm tra bản khách hàng không lộ giá vốn/lợi nhuận. */
function forbiddenKeys(obj: unknown, words: RegExp, prefix = ''): string[] {
  if (!obj || typeof obj !== 'object') return [];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => [
    ...(words.test(k) ? [`${prefix}${k}`] : []),
    ...forbiddenKeys(v, words, `${prefix}${k}.`),
  ]);
}

describe('SATI API – Sprint 4: dự toán, chi phí, lợi nhuận, VAT, định mức (PostgreSQL thật)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  beforeAll(async () => {
    const envFile = path.join(repoRoot, '.env');
    if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
    process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
    storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sati-storage-'));
    process.env.STORAGE_ROOT = storageRoot;
    process.env.DOCUMENT_PROCESSOR_URL = process.env.DOCUMENT_PROCESSOR_URL_TEST ?? 'http://127.0.0.1:59999';
    resetEnvCache();
    app = await createApp();
    prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_TEST } } });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await app?.close();
    fs.rmSync(storageRoot, { recursive: true, force: true });
  });

  const http = () => authed(app.getHttpServer());
  let projectId: string;
  let discNet: string;
  let discElec: string;
  let catNet: string;
  let catLabor: string;
  let vat8: string;
  let vat10: string;
  let kct: string;
  let itemVt: string;
  let itemNc: string;
  let itemIncomplete: string;
  const est = () => `/api/projects/${projectId}/estimate`;
  const get = async () => (await http().get(est()).expect(200)).body;

  describe('Thuế suất VAT (không có sẵn, người dùng khai báo)', () => {
    it('ban đầu chưa có thuế suất nào', async () => {
      expect((await http().get('/api/tax-rates').expect(200)).body).toEqual([]);
    });
    it('tạo thuế suất có / 0% / không chịu thuế; kiểm tra dữ liệu', async () => {
      vat8 = (await http().post('/api/tax-rates').send({ code: 'vat8', name: 'VAT 8%', kind: 'STANDARD', rate: '0.08' }).expect(201)).body.id;
      vat10 = (await http().post('/api/tax-rates').send({ code: 'VAT10', name: 'VAT 10%', kind: 'STANDARD', rate: '0.1' }).expect(201)).body.id;
      kct = (await http().post('/api/tax-rates').send({ code: 'KCT', name: 'Không chịu thuế', kind: 'EXEMPT' }).expect(201)).body.id;
      await http().post('/api/tax-rates').send({ code: 'VAT8', name: 'Trùng', kind: 'STANDARD', rate: '0.08' }).expect(409);
      await http().post('/api/tax-rates').send({ code: 'X', name: 'Sai', kind: 'STANDARD', rate: '' }).expect(400);
      const list = (await http().get('/api/tax-rates').expect(200)).body as { code: string; rate: string | null }[];
      expect(list.map((t) => t.code).sort()).toEqual(['KCT', 'VAT10', 'VAT8']);
      expect(list.find((t) => t.code === 'KCT')!.rate).toBeNull();
    });
  });

  describe('Thư viện định mức', () => {
    let normId: string;
    let catTmp: string;
    let tmpProject: string;
    it('tạo định mức, tạo phiên bản mới (không ghi đè), xác nhận', async () => {
      const n = await http().post('/api/norms').send({ code: 'cap-pt', name: 'Cáp mạng cho 1 điểm', normType: 'MATERIAL', value: '30', unit: 'm', baseUnit: 'điểm', referenceSource: 'Kinh nghiệm SatiGroup' }).expect(201);
      expect(n.body).toMatchObject({ code: 'CAP-PT', version: 1, confirmedAt: null });
      await http().post('/api/norms').send({ code: 'CAP-PT', name: 'x', normType: 'MATERIAL', value: '1', unit: 'm', baseUnit: 'điểm' }).expect(409);
      const v2 = await http().post(`/api/norms/${n.body.id}/new-version`).send({ code: 'CAP-PT', name: 'Cáp mạng cho 1 điểm', normType: 'MATERIAL', value: '35', unit: 'm', baseUnit: 'điểm' }).expect(201);
      expect(v2.body.version).toBe(2);
      normId = v2.body.id;
      const all = (await http().get('/api/norms?includeInactive=true').expect(200)).body as { version: number; isActive: boolean; value: string }[];
      expect(all.map((x) => [x.version, x.isActive, x.value])).toEqual([[2, true, '35'], [1, false, '30']]);
    });
    it('BOQ chỉ dùng định mức đã xác nhận; giá trị lấy từ thư viện', async () => {
      tmpProject = (await http().post('/api/projects').send({ name: 'Dự án định mức (MẪU)' }).expect(201)).body.id;
      await http().post(`/api/projects/${tmpProject}/boq`).send({}).expect(201);
      const d = (await http().get('/api/disciplines').expect(200)).body as { id: string; code: string }[];
      catTmp = (await http().post(`/api/projects/${tmpProject}/boq/categories`).send({ disciplineId: d[0].id, name: 'Mạng' }).expect(201)).body.id;
      const body = { categoryId: catTmp, itemType: 'MATERIAL', name: 'Cáp Cat6', unitName: 'm', formulaType: 'POINTS_X_NORM', formulaParams: { points: '100', normPerPoint: '99' }, normId, factorConfirmed: false, costSource: 'NONE' };
      const r1 = await http().post(`/api/projects/${tmpProject}/boq/items`).send(body).expect(400);
      expect(r1.body.message).toContain('chưa được xác nhận');
      await http().post(`/api/norms/${normId}/confirm`).send({ confirmedBy: 'KS. Kiểm thử' }).expect(201);
      await http().post(`/api/norms/${normId}/confirm`).send({ confirmedBy: 'KS. Kiểm thử' }).expect(409);
      const r2 = await http().post(`/api/projects/${tmpProject}/boq/items`).send({ ...body, factor: '1.1', factorConfirmed: true }).expect(201);
      expect(r2.body.quantity).toBe('3850'); // 100 điểm × 35 m/điểm × 1,10
      expect(r2.body.normId).toBe(normId);
      await http().post(`/api/projects/${tmpProject}/boq/items`).send({ ...body, formulaType: 'MANUAL', formulaParams: { quantity: '1' } }).expect(400);
    });
  });

  describe('Chuẩn bị BOQ (ví dụ Phần 17.4)', () => {
    it('dự án + BOQ: vật tư 500 triệu, nhân công 100 triệu, 1 dòng chưa có giá', async () => {
      projectId = (await http().post('/api/projects').send({ name: 'Dự án dự toán (MẪU)', budgetVnd: '850000000' }).expect(201)).body.id;
      await http().get(est()).expect(404);
      await http().post(est()).expect(400); // chưa có BOQ
      await http().post(`/api/projects/${projectId}/boq`).send({}).expect(201);
      const d = (await http().get('/api/disciplines').expect(200)).body as { id: string; code: string }[];
      discNet = d.find((x) => x.code === 'NETWORK_IT')!.id;
      discElec = d.find((x) => x.code === 'ELECTRICAL')!.id;
      catNet = (await http().post(`/api/projects/${projectId}/boq/categories`).send({ disciplineId: discNet, name: 'Thiết bị mạng' }).expect(201)).body.id;
      catLabor = (await http().post(`/api/projects/${projectId}/boq/categories`).send({ disciplineId: discElec, name: 'Nhân công điện' }).expect(201)).body.id;
      const mk = async (categoryId: string, itemType: string, name: string, unitCost?: string) =>
        (await http().post(`/api/projects/${projectId}/boq/items`).send({
          categoryId, itemType, name, unitName: 'gói', formulaType: 'MANUAL', formulaParams: { quantity: '1' }, factorConfirmed: false,
          ...(unitCost ? { costSource: 'MANUAL', unitCost, costNote: 'Báo giá kiểm thử' } : { costSource: 'NONE' }),
        }).expect(201)).body.id as string;
      itemVt = await mk(catNet, 'MATERIAL', 'Vật tư chính', '500000000');
      itemNc = await mk(catLabor, 'LABOR', 'Nhân công lắp đặt', '100000000');
      itemIncomplete = await mk(catNet, 'EQUIPMENT', 'Thiết bị chưa có giá');
      expect((await http().post(est()).expect(201)).body.status).toBe('DRAFT');
      await http().post(est()).expect(409);
    });
  });

  describe('Chi phí, margin, VAT', () => {
    it('chi phí trực tiếp ngoài BOQ + gián tiếp → tổng giá thành 660.000.000', async () => {
      await http().post(`${est()}/costs`).send({ kind: 'DIRECT', category: 'SURVEY', name: 'Sai nhóm', mode: 'AMOUNT', amount: '1' }).expect(400);
      await http().post(`${est()}/costs`).send({ kind: 'DIRECT', category: 'DIRECT_TRANSPORT', name: 'Vận chuyển', mode: 'AMOUNT', amount: '20000000' }).expect(201);
      await http().post(`${est()}/costs`).send({ kind: 'INDIRECT', category: 'PROJECT_MANAGEMENT', name: 'Quản lý', mode: 'AMOUNT', amount: '30000000' }).expect(201);
      const other = await http().post(`${est()}/costs`).send({ kind: 'INDIRECT', category: 'OTHER_INDIRECT', name: 'Khác', mode: 'RATE', rate: '0.05', base: 'DIRECT_TOTAL' }).expect(201);
      // sửa: 5% → số tiền 10 triệu
      await http().put(`${est()}/costs/${other.body.id}`).send({ kind: 'INDIRECT', category: 'OTHER_INDIRECT', name: 'Chi phí khác', mode: 'AMOUNT', amount: '10000000' }).expect(200);
      const e = await get();
      expect(e.result).toMatchObject({ boqDirect: '600000000', extraDirect: '20000000', directTotal: '620000000', indirectTotal: '40000000', contingency: '0', totalCost: '660000000' });
      expect(e.result.incompleteLineIds).toEqual([itemIncomplete]);
      expect(e.result.warnings.map((w: { code: string }) => w.code)).toEqual(expect.arrayContaining(['INCOMPLETE_LINES', 'NO_MARGIN']));
      expect(e.result.sellingPrice).toBe('0'); // chưa có margin → không tự đặt
    });
    it('margin 20% → giá bán 825.000.000, lợi nhuận 165.000.000, margin thực tế 20%; chống ghi đè', async () => {
      const e0 = await get();
      await http().put(`${est()}/settings`).send({ expectedVersion: e0.version, targetMargin: '1', contingencyMode: 'NONE' }).expect(400);
      await http().put(`${est()}/settings`).send({ expectedVersion: e0.version, targetMargin: '0.2', contingencyMode: 'NONE' }).expect(200);
      await http().put(`${est()}/settings`).send({ expectedVersion: e0.version, targetMargin: '0.3', contingencyMode: 'NONE' }).expect(409);
      const e = await get();
      expect(e.result).toMatchObject({ sellingPrice: '825000000', profit: '165000000', actualMargin: '0.2', targetMargin: '0.2', marginGap: '0' });
      const vt = e.lines.find((l: { boqItemId: string }) => l.boqItemId === itemVt);
      expect(vt.calc).toMatchObject({ fullCost: '550000000', unitSellPrice: '687500000' });
    });
    it('VAT theo loại dòng và ghi đè theo dòng; dòng chưa có thuế được cảnh báo', async () => {
      let e = await get();
      expect(e.result.vatComplete).toBe(false);
      await http().put(`${est()}/tax-rules`).send({ scope: 'ITEM_TYPE', targetKey: 'MATERIAL', taxRateId: vat8 }).expect(200);
      await http().put(`${est()}/tax-rules`).send({ scope: 'ITEM_TYPE', targetKey: 'NOPE', taxRateId: vat8 }).expect(400);
      await http().put(`${est()}/tax-rules`).send({ scope: 'DISCIPLINE', targetKey: discElec, taxRateId: kct }).expect(200);
      e = await get();
      expect(e.result.vatByRate).toEqual(expect.arrayContaining([
        { key: 'VAT8', rate: '0.08', base: '687500000', vat: '55000000' },
        { key: 'KCT', rate: null, base: '137500000', vat: '0' },
      ]));
      // ghi đè dòng nhân công: VAT 10%
      await http().put(`${est()}/lines`).send({ boqItemId: itemNc, taxRateId: vat10 }).expect(200);
      e = await get();
      expect(e.result.vatTotal).toBe('68750000');
      expect(e.result.totalPayment).toBe('893750000');
      expect(e.result.vatComplete).toBe(true);
      expect(e.lines.find((l: { boqItemId: string }) => l.boqItemId === itemNc).taxSource).toBe('LINE');
      // Thuế suất đã dùng: không đổi tỷ lệ
      await http().put(`/api/tax-rates/${vat10}`).send({ code: 'VAT10', name: 'VAT 10%', kind: 'STANDARD', rate: '0.05' }).expect(409);
      await http().put(`/api/tax-rates/${vat10}`).send({ code: 'VAT10', name: 'Thuế GTGT 10%', kind: 'STANDARD', rate: '0.1' }).expect(200);
    });
    it('vượt ngân sách dự kiến (850 triệu) được cảnh báo', async () => {
      const e = await get();
      expect(e.budget.overBudget).toBe(true);
      expect(e.result.warnings.map((w: { code: string }) => w.code)).toContain('OVER_BUDGET');
    });
    it('margin theo bộ môn / nhóm; giá bán nhập tay phải có lý do, cảnh báo margin thấp', async () => {
      await http().put(`${est()}/margin-rules`).send({ scope: 'DISCIPLINE', targetId: discElec, margin: '0.1' }).expect(200);
      await http().put(`${est()}/margin-rules`).send({ scope: 'CATEGORY', targetId: catNet, margin: '0.25' }).expect(200);
      let e = await get();
      expect(e.lines.find((l: { boqItemId: string }) => l.boqItemId === itemVt).calc).toMatchObject({ marginSource: 'CATEGORY', unitSellPrice: '733333333' });
      expect(e.lines.find((l: { boqItemId: string }) => l.boqItemId === itemNc).calc).toMatchObject({ marginSource: 'DISCIPLINE', unitSellPrice: '122222222' });
      await http().put(`${est()}/margin-rules`).send({ scope: 'CATEGORY', targetId: catNet, margin: null }).expect(200);
      await http().put(`${est()}/margin-rules`).send({ scope: 'DISCIPLINE', targetId: discElec, margin: '' }).expect(200);
      await http().put(`${est()}/lines`).send({ boqItemId: itemVt, unitSellPrice: '600000000' }).expect(400);
      await http().put(`${est()}/lines`).send({ boqItemId: itemVt, unitSellPrice: '600000000', note: 'Khách hàng ép giá' }).expect(200);
      e = await get();
      expect(e.result.sellingPrice).toBe('737500000');
      expect(e.result.warnings.map((w: { code: string }) => w.code)).toEqual(expect.arrayContaining(['MARGIN_BELOW_TARGET', 'LINE_MARGIN_BELOW_TARGET']));
      await http().put(`${est()}/lines`).send({ boqItemId: itemVt, unitSellPrice: null }).expect(200);
      expect((await get()).result.sellingPrice).toBe('825000000');
    });
    it('chiết khấu và dự phòng (phải ghi cơ sở)', async () => {
      const e0 = await get();
      await http().put(`${est()}/settings`).send({ expectedVersion: e0.version, targetMargin: '0.2', contingencyMode: 'RATE', contingencyRate: '0.05', contingencyBase: 'DIRECT' }).expect(400);
      await http().put(`${est()}/settings`).send({
        expectedVersion: e0.version, targetMargin: '0.2', discountRate: '0.05', discountAmount: '1000000',
        contingencyMode: 'AMOUNT', contingencyAmount: '0', contingencyNote: 'Không dự phòng thêm',
      }).expect(200);
      const e = await get();
      expect(e.result).toMatchObject({ discountTotal: '42250000', sellingPrice: '782750000', profit: '122750000' });
      await http().put(`${est()}/settings`).send({ expectedVersion: e.version, targetMargin: '0.2', contingencyMode: 'NONE' }).expect(200);
    });
  });

  describe('Bản khách hàng, phiên bản, duyệt', () => {
    it('bản khách hàng không chứa giá vốn, chi phí, lợi nhuận, margin', async () => {
      const c = (await http().get(`${est()}/customer`).expect(200)).body;
      expect(forbiddenKeys(c, /cost|profit|margin|allocated|direct|budget/i)).toEqual([]);
      expect(JSON.stringify(c)).not.toContain('550000000');
      expect(c.lines).toHaveLength(2);
      // STT liên tục theo thứ tự trình bày bộ môn → nhóm
      expect(c.lines.map((l: { no: number }) => l.no)).toEqual([1, 2]);
      const pos = c.lines.map((l: { disciplineId: string }) => c.disciplines.findIndex((d: { id: string }) => d.id === l.disciplineId));
      expect(pos).toEqual([...pos].sort((a: number, b: number) => a - b));
      expect(c.totals).toMatchObject({ subtotal: '825000000', afterDiscount: '825000000', vatTotal: '68750000', totalPayment: '893750000' });
      expect(c.notes[0]).toContain('chưa có giá bán');
    });
    it('không lưu phiên bản khi còn dòng chưa có giá bán', async () => {
      const e = await get();
      await http().put(`${est()}/settings`).send({ expectedVersion: e.version, targetMargin: null, contingencyMode: 'NONE' }).expect(200);
      await http().post(`${est()}/revisions`).send({}).expect(400);
      await http().put(`${est()}/settings`).send({ expectedVersion: e.version + 1, targetMargin: '0.2', contingencyMode: 'NONE' }).expect(200);
    });
    it('lưu R1; không duyệt khi còn dòng thiếu dữ liệu; BOQ đổi → phải lưu bản mới; duyệt R2', async () => {
      const r1 = await http().post(`${est()}/revisions`).send({ note: 'Bản đầu' }).expect(201);
      expect(r1.body).toMatchObject({ revisionNo: 1, totalCost: '660000000', sellingPrice: '825000000', profit: '165000000' });
      expect((await get()).hasUnsavedChanges).toBe(false);
      const bad = await http().post(`${est()}/approvals`).send({ revisionNo: 1, action: 'APPROVE' }).expect(400);
      expect(bad.body.message).toContain('thiếu');
      await http().post(`${est()}/approvals`).send({ revisionNo: 1, action: 'REJECT' }).expect(400); // thiếu lý do
      await http().post(`${est()}/approvals`).send({ revisionNo: 1, action: 'REJECT', note: 'Còn thiết bị chưa có giá' }).expect(201);
      // Xóa dòng thiếu giá trên BOQ → dự toán có thay đổi chưa lưu
      await http().post(`/api/projects/${projectId}/boq/items/delete`).send({ itemIds: [itemIncomplete] }).expect(201);
      expect((await get()).hasUnsavedChanges).toBe(true);
      await http().post(`${est()}/approvals`).send({ revisionNo: 1, action: 'APPROVE' }).expect(400);
      const r2 = await http().post(`${est()}/revisions`).send({ note: 'Bản hoàn chỉnh' }).expect(201);
      expect(r2.body.revisionNo).toBe(2);
      await http().post(`${est()}/approvals`).send({ revisionNo: 1, action: 'APPROVE' }).expect(400); // chỉ bản mới nhất
      await http().post(`${est()}/approvals`).send({ revisionNo: 2, action: 'APPROVE', note: 'Duyệt nội bộ' }).expect(201);
      const e = await get();
      expect(e).toMatchObject({ status: 'INTERNAL_APPROVED', approvedRevisionNo: 2, hasUnsavedChanges: false });
      expect(e.revisions[0].approvals[0].action).toBe('APPROVE');
      // Phiên bản bất biến
      const rev = await prisma.estimateRevision.findFirstOrThrow({ where: { revisionNo: 1, estimate: { projectId } } });
      await expect(prisma.estimateRevision.update({ where: { id: rev.id }, data: { note: 'sửa' } })).rejects.toThrow();
      await expect(prisma.estimateRevision.delete({ where: { id: rev.id } })).rejects.toThrow();
      await expect(prisma.estimateApproval.deleteMany({ where: { revisionId: rev.id } })).rejects.toThrow();
      const snap = (await http().get(`${est()}/revisions/1`).expect(200)).body;
      expect(snap.snapshot.result.incompleteLineIds).toEqual([itemIncomplete]);
      // Sửa cấu hình sau khi duyệt → về nháp
      await http().put(`${est()}/settings`).send({ expectedVersion: e.version, targetMargin: '0.2', contingencyMode: 'NONE', note: 'ghi chú' }).expect(200);
      expect((await get()).status).toBe('DRAFT');
    });
    it('danh sách dự toán và dashboard tài chính theo phiên bản đã lưu', async () => {
      const list = (await http().get('/api/estimates').expect(200)).body as { projectId: string; sellingPrice: string; overBudget: boolean }[];
      expect(list.find((x) => x.projectId === projectId)).toMatchObject({ sellingPrice: '825000000', overBudget: true });
      const d = (await http().get('/api/dashboard').expect(200)).body;
      expect(d.finance).toMatchObject({ totalEstimateValue: '825000000', totalCost: '660000000', totalExpectedProfit: '165000000', averageMargin: '0.2' });
      expect(d.alerts.overBudgetProjects).toBe(1);
      expect(d.alerts.overBudgetList[0]).toMatchObject({ totalPayment: '893750000', budgetVnd: '850000000' });
    });
    it('xóa khoản chi phí (xóa mềm)', async () => {
      const e = await get();
      const transport = e.costs.find((c: { category: string }) => c.category === 'DIRECT_TRANSPORT');
      await http().delete(`${est()}/costs/${transport.id}`).expect(200);
      expect((await get()).result.totalCost).toBe('640000000');
      expect(await prisma.projectCost.count({ where: { id: transport.id } })).toBe(1);
    });
  });
});
