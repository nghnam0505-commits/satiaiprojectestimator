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
const importXlsx = path.join(repoRoot, 'services', 'document-processor', 'tests', 'fixtures', 'import_sample.xlsx');
const PROCESSOR = process.env.DOCUMENT_PROCESSOR_URL_TEST;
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

type Item = { id: string; code: string; quantity: string | null; unitCost: string | null; costAmount: string | null; updatedAt: string; status: string; formulaText: string | null; costSource: string; categoryId: string; sources: { sourceType: string; reference: string | null; fileName: string | null; sheetOrPage: string | null }[] };

describe('SATI API – Sprint 3: bóc tách BOQ (PostgreSQL thật)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  beforeAll(async () => {
    const envFile = path.join(repoRoot, '.env');
    if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
    process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
    storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sati-storage-'));
    process.env.STORAGE_ROOT = storageRoot;
    process.env.MAX_UPLOAD_MB = '20';
    process.env.DOCUMENT_PROCESSOR_URL = PROCESSOR ?? 'http://127.0.0.1:59999';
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
  let catSwitch: string;
  let catCable: string;
  let catPower: string;
  let materialId: string;
  const base = () => `/api/projects/${projectId}/boq`;
  const sheet = async () => (await http().get(base()).expect(200)).body as {
    items: Item[]; summary: { total: { total: string; lines: number; incompleteLines: number }; byCategory: Record<string, { total: string; lines: number; incompleteLines: number }>; byDiscipline: Record<string, { total: string }> };
    revisions: { revisionNo: number; totalCost: string }[]; hasUnsavedChanges: boolean; version: number;
  };
  const item = async (code: string) => (await sheet()).items.find((i) => i.code === code)!;

  describe('Chuẩn bị', () => {
    it('có bộ môn từ seed, tạo bộ môn mới, không trùng mã', async () => {
      const d = (await http().get('/api/disciplines').expect(200)).body as { id: string; code: string }[];
      discNet = d.find((x) => x.code === 'NETWORK_IT')!.id;
      discElec = d.find((x) => x.code === 'ELECTRICAL')!.id;
      expect(d.map((x) => x.code)).toEqual(expect.arrayContaining(['INTERIOR', 'ELECTRICAL', 'NETWORK_IT', 'MEP_ELV', 'EQUIPMENT', 'OTHER']));
      await http().post('/api/disciplines').send({ code: 'pccc', name: 'Phòng cháy chữa cháy' }).expect(201);
      await http().post('/api/disciplines').send({ code: 'PCCC', name: 'Trùng' }).expect(409);
    });
    it('tạo dự án, vật tư có báo giá', async () => {
      projectId = (await http().post('/api/projects').send({ name: 'Dự án kiểm thử BOQ (MẪU)' }).expect(201)).body.id;
      const units = (await http().get('/api/units').expect(200)).body as { id: string; name: string }[];
      const cats = (await http().get('/api/material-categories').expect(200)).body as { id: string; code: string }[];
      const m = await http().post('/api/materials').send({
        name: 'Switch 24 cổng BOQ-MẪU', categoryId: cats.find((c) => c.code === 'TB')!.id, unitId: units.find((u) => u.name === 'Cái')!.id,
      }).expect(201);
      materialId = m.body.id;
      const s = await http().post('/api/suppliers').send({ name: 'NCC BOQ (MẪU)' }).expect(201);
      await http().post('/api/supplier-quotes').send({
        materialId, supplierId: s.body.id, quoteDate: '2026-11-01', purchasePrice: '5000000', priceIncludesVat: false, costBasis: 'EX_VAT',
      }).expect(201);
    });
  });

  describe('BOQ và nhóm', () => {
    it('chưa có BOQ → 404; tạo BOQ; không tạo BOQ thứ hai', async () => {
      await http().get(base()).expect(404);
      const r = await http().post(base()).send({}).expect(201);
      expect(r.body.status).toBe('DRAFT');
      await http().post(base()).send({}).expect(409);
      const list = (await http().get('/api/boq').expect(200)).body as { projectId: string }[];
      expect(list.some((x) => x.projectId === projectId)).toBe(true);
    });
    it('tạo nhóm theo bộ môn, mã nhóm tự sinh', async () => {
      const a = await http().post(`${base()}/categories`).send({ disciplineId: discNet, name: 'Thiết bị mạng' }).expect(201);
      expect(a.body.code).toBe('NETWORK_IT.01');
      catSwitch = a.body.id;
      catCable = (await http().post(`${base()}/categories`).send({ disciplineId: discNet, name: 'Cáp mạng' }).expect(201)).body.id;
      catPower = (await http().post(`${base()}/categories`).send({ disciplineId: discElec, name: 'Cáp điện' }).expect(201)).body.id;
      const ren = await http().put(`${base()}/categories/${catCable}`).send({ name: 'Cáp mạng Cat6' }).expect(200);
      expect(ren.body.name).toBe('Cáp mạng Cat6');
    });
  });

  describe('Dòng BOQ và công thức khối lượng', () => {
    it('L×W×hệ số: hệ số ≠ 1 phải được người dùng xác nhận', async () => {
      const body = {
        categoryId: catCable, itemType: 'MATERIAL', name: 'Sàn nâng (MẪU)', unitName: 'm2',
        formulaType: 'L_W', formulaParams: { length: '100', width: '35' }, factor: '1.10', factorConfirmed: false, costSource: 'NONE',
      };
      const r1 = await http().post(`${base()}/items`).send(body).expect(400);
      expect(r1.body.message).toContain('xác nhận');
      const r2 = await http().post(`${base()}/items`).send({ ...body, factorConfirmed: true }).expect(201);
      expect(r2.body.code).toBe('BOQ-0001');
      expect(r2.body.quantity).toBe('3850');
      expect(r2.body.formulaText).toBe('100 × 35 × 1.1 = 3850');
      expect(r2.body.costAmount).toBeNull(); // chưa có giá vốn → không tự bịa
    });
    it('không áp hệ số mặc định: không gửi hệ số → giữ nguyên khối lượng', async () => {
      const r = await http().post(`${base()}/items`).send({
        categoryId: catCable, itemType: 'MATERIAL', name: 'Cáp Cat6 (MẪU)', unitName: 'm',
        formulaType: 'QTY_X_POSITIONS', formulaParams: { quantityPerPosition: '35', positions: '100' }, factorConfirmed: false,
        costSource: 'MANUAL', unitCost: '8500', costNote: 'Báo giá miệng NCC X 20/11',
      }).expect(201);
      expect(r.body.quantity).toBe('3500');
      expect(r.body.factor).toBeNull();
      expect(r.body.costAmount).toBe('29750000');
    });
    it('giá vốn nhập tay phải ghi nguồn; tham số thiếu/âm bị từ chối', async () => {
      const b = { categoryId: catPower, itemType: 'MATERIAL', name: 'X', formulaType: 'MANUAL', formulaParams: { quantity: '1' }, factorConfirmed: false };
      await http().post(`${base()}/items`).send({ ...b, costSource: 'MANUAL', unitCost: '100' }).expect(400);
      await http().post(`${base()}/items`).send({ ...b, formulaType: 'L_W_H', formulaParams: { length: '1', width: '2' }, costSource: 'NONE' }).expect(400);
      await http().post(`${base()}/items`).send({ ...b, formulaParams: { quantity: '-1' }, costSource: 'NONE' }).expect(400);
    });
    it('lấy giá vốn từ thư viện (báo giá còn hiệu lực), không lấy giá thị trường', async () => {
      const r = await http().post(`${base()}/items`).send({
        categoryId: catSwitch, itemType: 'EQUIPMENT', materialId, name: 'Switch 24 cổng', formulaType: 'POINTS_X_NORM',
        formulaParams: { points: '48', normPerPoint: '0.0417' }, factorConfirmed: false, costSource: 'LIBRARY_QUOTE',
      }).expect(201);
      expect(r.body.quantity).toBe('2.0016');
      expect(r.body.unitCost).toBe('5000000');
      expect(r.body.costNote).toContain('NCC BOQ (MẪU)');
      expect(r.body.costAmount).toBe('10008000');
      const bad = await http().post(`${base()}/items`).send({
        categoryId: catSwitch, itemType: 'EQUIPMENT', materialId, name: 'Switch', unitName: 'Bộ', formulaType: 'MANUAL',
        formulaParams: { quantity: '1' }, factorConfirmed: false, costSource: 'LIBRARY_QUOTE',
      }).expect(400);
      expect(bad.body.message).toContain('khác đơn vị');
    });
    it('khối lượng từ bản vẽ phải có tham chiếu và truy vết được nguồn', async () => {
      const b = { categoryId: catPower, itemType: 'MATERIAL', name: 'Cáp điện CV 2.5 (MẪU)', unitName: 'm', formulaType: 'DRAWING', formulaParams: { quantity: '420' }, factorConfirmed: false, costSource: 'NONE' };
      await http().post(`${base()}/items`).send(b).expect(400);
      const r = await http().post(`${base()}/items`).send({ ...b, drawingRef: 'E-02.pdf, trang 3, tầng 2' }).expect(201);
      const it = await item(r.body.code);
      expect(it.sources).toEqual([expect.objectContaining({ sourceType: 'DRAWING', reference: 'E-02.pdf, trang 3, tầng 2' })]);
    });
    it('dòng chưa có khối lượng được lưu với khối lượng trống (không coi là 0)', async () => {
      const r = await http().post(`${base()}/items`).send({
        categoryId: catPower, itemType: 'LABOR', name: 'Nhân công kéo cáp (MẪU)', formulaType: 'MANUAL', formulaParams: {}, factorConfirmed: false, costSource: 'NONE',
      }).expect(201);
      expect(r.body.quantity).toBeNull();
    });
  });

  describe('Sửa nhanh kiểu Excel, dán dòng, tổng nhóm', () => {
    it('sửa ô khối lượng → công thức chuyển về nhập tay; chống ghi đè khi dữ liệu cũ', async () => {
      const it0 = await item('BOQ-0002');
      const r = await http().patch(`${base()}/items/${it0.id}`).send({ expectedUpdatedAt: it0.updatedAt, quantity: '3600' }).expect(200);
      expect(r.body.quantity).toBe('3600');
      expect(r.body.formulaType).toBe('MANUAL');
      expect(r.body.costAmount).toBe('30600000');
      const stale = await http().patch(`${base()}/items/${it0.id}`).send({ expectedUpdatedAt: it0.updatedAt, quantity: '1' }).expect(409);
      expect(stale.body.message).toContain('sửa ở nơi khác');
    });
    it('sửa ô giá vốn cần nguồn; xóa giá → thành tiền trống', async () => {
      const it0 = await item('BOQ-0001');
      await http().patch(`${base()}/items/${it0.id}`).send({ expectedUpdatedAt: it0.updatedAt, unitCost: '450000' }).expect(400);
      const r = await http().patch(`${base()}/items/${it0.id}`).send({ expectedUpdatedAt: it0.updatedAt, unitCost: '450000', costNote: 'Báo giá NCC Y 22/11' }).expect(200);
      expect(r.body.costAmount).toBe('1732500000');
      const r2 = await http().patch(`${base()}/items/${it0.id}`).send({ expectedUpdatedAt: r.body.updatedAt, unitCost: '' }).expect(200);
      expect(r2.body.costAmount).toBeNull();
      expect(r2.body.costSource).toBe('NONE');
      await http().patch(`${base()}/items/${it0.id}`).send({ expectedUpdatedAt: r2.body.updatedAt, unitCost: '450000', costNote: 'Báo giá NCC Y 22/11' }).expect(200);
    });
    it('dán nhiều dòng từ Excel', async () => {
      await http().post(`${base()}/paste`).send({ categoryId: catPower, itemType: 'CONSUMABLE', rows: [{ name: 'Băng keo', unitCost: '5000' }] }).expect(400);
      const r = await http().post(`${base()}/paste`).send({
        categoryId: catPower, itemType: 'CONSUMABLE', costNote: 'Bảng giá nội bộ 11/2026',
        rows: [{ name: 'Băng keo điện (MẪU)', unitName: 'cuộn', quantity: '20', unitCost: '5000' }, { name: 'Ống ruột gà (MẪU)', unitName: 'm', quantity: '150' }],
      }).expect(201);
      expect(r.body.created).toBe(2);
    });
    it('tổng theo nhóm, bộ môn và toàn BOQ; đếm dòng thiếu dữ liệu', async () => {
      const s = await sheet();
      // 0001: 3850×450000 = 1.732.500.000 ; 0002: 3600×8500 = 30.600.000 ; 0003: 10.008.000 ; băng keo 100.000
      expect(s.summary.byCategory[catCable].total).toBe('1763100000');
      expect(s.summary.byCategory[catSwitch].total).toBe('10008000');
      expect(s.summary.byCategory[catPower]).toMatchObject({ total: '100000', lines: 4, incompleteLines: 3 });
      expect(s.summary.byDiscipline[discNet].total).toBe('1773108000');
      expect(s.summary.total).toMatchObject({ total: '1773208000', lines: 7, incompleteLines: 3 });
    });
  });

  describe('Duyệt, khóa, xóa, phiên bản', () => {
    it('không duyệt dòng chưa có khối lượng; duyệt → khóa sửa và xóa', async () => {
      const s = await sheet();
      const noQty = s.items.find((i) => i.quantity === null)!;
      const r = await http().post(`${base()}/approve`).send({ itemIds: [noQty.id] }).expect(400);
      expect(r.body.message).toContain('chưa có khối lượng');
      const it0 = await item('BOQ-0002');
      await http().post(`${base()}/approve`).send({ itemIds: [it0.id], note: 'KS. A duyệt' }).expect(201);
      const locked = await item('BOQ-0002');
      expect(locked.status).toBe('APPROVED');
      const p = await http().patch(`${base()}/items/${it0.id}`).send({ expectedUpdatedAt: locked.updatedAt, quantity: '1' }).expect(409);
      expect(p.body.message).toContain('khóa');
      await http().post(`${base()}/items/delete`).send({ itemIds: [it0.id] }).expect(409);
    });
    it('mở khóa phải có lý do; lịch sử ghi lại duyệt/mở khóa', async () => {
      const it0 = await item('BOQ-0002');
      await http().post(`${base()}/unlock`).send({ itemIds: [it0.id], reason: '' }).expect(400);
      await http().post(`${base()}/unlock`).send({ itemIds: [it0.id], reason: 'Chủ đầu tư đổi số vị trí' }).expect(201);
      const h = await http().get(`${base()}/items/${it0.id}/history`).expect(200);
      expect(h.body.approvals.map((a: { action: string }) => a.action)).toEqual(['UNLOCK', 'APPROVE']);
      expect(h.body.audit.length).toBeGreaterThan(0);
      await http().post(`${base()}/approve`).send({ itemIds: [it0.id] }).expect(201);
    });
    it('xóa dòng (xóa mềm) và không xóa nhóm còn dòng', async () => {
      const s = await sheet();
      const tape = s.items.find((i) => i.costAmount === '100000')!;
      await http().delete(`${base()}/categories/${catPower}`).expect(409);
      await http().post(`${base()}/items/delete`).send({ itemIds: [tape.id] }).expect(201);
      expect((await sheet()).items.some((i) => i.id === tape.id)).toBe(false);
      expect(await prisma.boqItem.count({ where: { id: tape.id } })).toBe(1); // vẫn còn trong DB
      const empty = (await http().post(`${base()}/categories`).send({ disciplineId: discElec, name: 'Nhóm tạm' }).expect(201)).body.id;
      await http().delete(`${base()}/categories/${empty}`).expect(200);
    });
    it('lưu phiên bản: chụp nguyên BOQ, không sửa/xóa được phiên bản cũ', async () => {
      expect((await sheet()).hasUnsavedChanges).toBe(true);
      const r1 = await http().post(`${base()}/revisions`).send({ note: 'Bản nộp nội bộ lần 1' }).expect(201);
      expect(r1.body).toMatchObject({ revisionNo: 1, totalCost: '1773108000', itemCount: 6 });
      expect((await sheet()).hasUnsavedChanges).toBe(false);
      const it1 = await item('BOQ-0003');
      await http().patch(`${base()}/items/${it1.id}`).send({ expectedUpdatedAt: it1.updatedAt, quantity: '3' }).expect(200);
      const r2 = await http().post(`${base()}/revisions`).send({}).expect(201);
      expect(r2.body.revisionNo).toBe(2);
      expect(r2.body.totalCost).toBe('1778100000');
      const old = await http().get(`${base()}/revisions/1`).expect(200);
      expect(old.body.snapshot.items.find((i: { code: string }) => i.code === 'BOQ-0003').quantity).toBe('2.0016');
      await expect(prisma.boqRevision.update({ where: { id: r1.body.id }, data: { note: 'sửa' } })).rejects.toThrow();
      await expect(prisma.boqRevision.delete({ where: { id: r1.body.id } })).rejects.toThrow();
      await http().get(`${base()}/revisions/9`).expect(404);
    });
    it('cập nhật giá thư viện chỉ cho dòng chưa duyệt lấy giá thư viện', async () => {
      const r = await http().post(`${base()}/refresh-costs`).expect(201);
      expect(r.body).toMatchObject({ checked: 1, changed: 0, missing: [] });
    });
  });

  describe('Tạo BOQ từ dữ liệu import Excel đã xác nhận', () => {
    let impProject: string;
    let batchId: string;
    beforeAll(async () => {
      impProject = (await http().post('/api/projects').send({ name: 'Dự án BOQ từ import (MẪU)' }).expect(201)).body.id;
      await http().post(`/api/projects/${impProject}/boq`).send({}).expect(201);
    });

    (PROCESSOR ? it : it.skip)('chỉ nhận phiên đã xác nhận; tạo dòng có truy vết file/sheet/dòng; không chuyển lần hai', async () => {
      const documentId = (await http().post(`/api/projects/${impProject}/documents`).field('category', 'BOQ').attach('file', importXlsx).expect(201)).body.id;
      const r = await http().post('/api/imports').send({
        projectId: impProject, documentId, versionNo: 1, sheetName: 'Bao gia', headerRow: 3, dataStartRow: 4,
        columnMapping: { A: 'line_no', B: 'description', C: 'origin', D: 'unit', E: 'quantity', F: 'selling_unit_price', G: 'selling_amount', H: 'purchase_unit_price', I: 'purchase_amount', J: 'note', K: 'market_unit_price' },
      }).expect(201);
      batchId = r.body.id;
      const url = `/api/projects/${impProject}/boq/from-import`;
      await http().post(url).send({ importBatchId: batchId, disciplineId: discElec, itemType: 'MATERIAL' }).expect(400);
      const supplier = (await http().post('/api/suppliers').send({ name: 'NCC import BOQ (MẪU)' }).expect(201)).body.id;
      const cats = (await http().get('/api/material-categories').expect(200)).body as { id: string; code: string }[];
      await http().post(`/api/imports/${batchId}/confirm`).send({
        recordPurchasePrices: true, supplierId: supplier, quoteDate: '2026-10-21', priceIncludesVat: true, vatRate: '0.08', costBasis: 'EX_VAT',
        recordReferencePrices: true, categoryId: cats.find((c) => c.code === 'TB')!.id, decisions: [{ rowNumber: 11, decision: 'SKIP' }],
      }).expect(201);
      // Không lấy dự án khác
      await http().post(`${base()}/from-import`).send({ importBatchId: batchId, disciplineId: discElec, itemType: 'MATERIAL' }).expect(404);

      const ok = await http().post(url).send({ importBatchId: batchId, disciplineId: discElec, itemType: 'MATERIAL' }).expect(201);
      expect(ok.body.created).toBe(4);
      const s = (await http().get(`/api/projects/${impProject}/boq`).expect(200)).body as { items: Item[] };
      expect(s.items).toHaveLength(4);
      const loa = s.items.find((i) => i.sources[0].reference === 'Dòng 5 (+6)')!;
      expect(loa).toBeTruthy();
      expect(loa.sources[0]).toMatchObject({ sourceType: 'EXCEL_IMPORT', fileName: 'import_sample.xlsx', sheetOrPage: 'Bao gia' });
      expect(loa.costSource).toBe('LIBRARY_QUOTE');
      expect(loa.unitCost).toBe('1250000'); // giá nhập đã tách VAT – không lấy giá bán hay giá thị trường
      // Dòng #REF! (bị bỏ qua) không vào BOQ
      expect(s.items.every((i) => !i.sources[0].reference?.startsWith('Dòng 9'))).toBe(true);
      await http().post(url).send({ importBatchId: batchId, disciplineId: discElec, itemType: 'MATERIAL' }).expect(409);
    });
  });
});
