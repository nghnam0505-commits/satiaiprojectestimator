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
const SAMPLE = process.env.SATI_SAMPLE_XLSX;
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

describe('SATI API – Sprint 2: vật tư, NCC, giá vốn, import (PostgreSQL thật)', () => {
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
  let unitCai: string;
  let unitMet: string;
  let catTb: string;
  let materialId: string;
  let supplierA: string;
  let supplierB: string;

  describe('Danh mục nền', () => {
    it('có đơn vị tính và nhóm vật tư từ seed', async () => {
      const units = (await http().get('/api/units').expect(200)).body as { id: string; name: string }[];
      unitCai = units.find((u) => u.name === 'Cái')!.id;
      unitMet = units.find((u) => u.name === 'Mét')!.id;
      expect(unitCai && unitMet).toBeTruthy();
      const cats = (await http().get('/api/material-categories').expect(200)).body as { id: string; code: string }[];
      catTb = cats.find((c) => c.code === 'TB')!.id;
      expect(catTb).toBeTruthy();
    });
    it('không tạo trùng đơn vị (không phân biệt hoa thường, dấu)', async () => {
      const r = await http().post('/api/units').send({ name: 'cái' }).expect(409);
      expect(r.body.message).toContain('đã tồn tại');
      await http().post('/api/units').send({ name: 'Bao' }).expect(201);
    });
  });

  describe('Vật tư', () => {
    it('tạo vật tư, mã tự sinh VT-xxxxx', async () => {
      const r = await http().post('/api/materials').send({
        name: 'Switch PoE 24 cổng', categoryId: catTb, disciplineCode: 'NETWORK_IT', brand: 'Cisco', model: 'CBS350-24P',
        origin: 'Trung Quốc', unitId: unitCai, specification: '24 cổng PoE+, 4 SFP',
      }).expect(201);
      expect(r.body.code).toMatch(/^VT-\d{5}$/);
      materialId = r.body.id;
    });
    it('cảnh báo trùng tên – chỉ tạo khi người dùng xác nhận', async () => {
      const body = { name: 'switch poe 24 CỔNG', model: 'CBS350-24P', unitId: unitCai };
      const r = await http().post('/api/materials').send(body).expect(409);
      expect(r.body.duplicates[0].id).toBe(materialId);
      const ok = await http().post('/api/materials?confirmDuplicate=true').send({ ...body, model: 'CBS350-24P-B' }).expect(201);
      expect(ok.body.id).not.toBe(materialId);
    });
    it('kiểm tra dữ liệu: thiếu đơn vị → 400 tiếng Việt', async () => {
      const r = await http().post('/api/materials').send({ name: 'Thiếu ĐVT' }).expect(400);
      expect(JSON.stringify(r.body)).toContain('Chọn đơn vị tính');
    });
    it('tìm kiếm không dấu và lọc theo trạng thái giá', async () => {
      const r = await http().get('/api/materials').query({ search: 'switch poe' }).expect(200);
      expect(r.body.total).toBeGreaterThanOrEqual(2);
      const missing = await http().get('/api/materials').query({ priceStatus: 'MISSING' }).expect(200);
      expect(missing.body.items.some((m: { id: string }) => m.id === materialId)).toBe(true);
    });
  });

  describe('Nhà cung cấp & báo giá', () => {
    it('tạo NCC, mã NCC-xxxx, chặn trùng mã số thuế', async () => {
      const a = await http().post('/api/suppliers').send({ name: 'Công ty TNHH Thiết bị A (MẪU)', taxCode: '0312345678', paymentTerms: 'Công nợ 30 ngày' }).expect(201);
      expect(a.body.code).toMatch(/^NCC-\d{4}$/);
      supplierA = a.body.id;
      await http().post('/api/suppliers').send({ name: 'Trùng MST', taxCode: '0312345678' }).expect(409);
      supplierB = (await http().post('/api/suppliers').send({ name: 'Công ty B (MẪU)' }).expect(201)).body.id;
    });
    it('tính thử giá vốn: giá đã VAT 8% → tách VAT, cộng vận chuyển', async () => {
      const r = await http().post('/api/supplier-quotes/preview').send({
        materialId, quoteDate: '2026-11-01', purchasePrice: '10800000', priceIncludesVat: true, vatRate: '0.08',
        shippingPerUnit: '200000', costBasis: 'WITH_SHIPPING',
      }).expect(201);
      expect(r.body.priceExVat).toBe('10000000');
      expect(r.body.unitCost).toBe('10200000');
    });
    it('chặn cộng trùng vận chuyển', async () => {
      const r = await http().post('/api/supplier-quotes/preview').send({
        materialId, quoteDate: '2026-11-01', purchasePrice: '1000', priceIncludesVat: false, shippingPerUnit: '50',
        shippingIncludedInPrice: true, costBasis: 'WITH_SHIPPING',
      }).expect(400);
      expect(r.body.message).toContain('trùng');
    });
    it('lưu nhiều báo giá; so sánh NCC sắp xếp theo giá vốn; không tự đặt hàng', async () => {
      await http().post('/api/supplier-quotes').send({
        materialId, supplierId: supplierA, quoteDate: '2026-11-01', validUntil: '2026-12-31', purchasePrice: '10000000',
        priceIncludesVat: false, costBasis: 'EX_VAT', leadTimeDays: 7, warrantyMonths: 12,
      }).expect(201);
      await http().post('/api/supplier-quotes').send({
        materialId, supplierId: supplierB, quoteDate: '2026-11-05', purchasePrice: '9500000', priceIncludesVat: false,
        discountMode: 'RATE', discountValue: '0.05', costBasis: 'EX_VAT',
      }).expect(201);
      const c = await http().get(`/api/materials/${materialId}/supplier-comparison`).expect(200);
      expect(c.body.rows).toHaveLength(2);
      expect(c.body.rows[0].supplier.id).toBe(supplierB);
      expect(c.body.rows[0].unitCost).toBe('9025000');
      expect(c.body.rows[1].paymentTerms).toBe('Công nợ 30 ngày');
      expect(c.body.note).toContain('không tự đặt hàng');
    });
    it('báo giá mới KHÔNG ghi đè lịch sử: lịch sử giá giữ đủ các lần', async () => {
      await http().post('/api/supplier-quotes').send({
        materialId, supplierId: supplierA, quoteDate: '2026-11-20', purchasePrice: '9900000', priceIncludesVat: false, costBasis: 'EX_VAT',
      }).expect(201);
      const m = await http().get(`/api/materials/${materialId}`).expect(200);
      const purchase = m.body.priceHistory.filter((h: { priceType: string }) => h.priceType === 'PURCHASE');
      expect(purchase).toHaveLength(3);
      expect(m.body.quotes).toHaveLength(3);
    });
    it('lịch sử giá & báo giá được bảo vệ ở tầng database (không sửa/xóa)', async () => {
      await expect(prisma.$executeRawUnsafe(`UPDATE material_price_history SET unit_price = 1 WHERE material_id = '${materialId}'`)).rejects.toThrow(/append-only/);
      await expect(prisma.$executeRawUnsafe(`DELETE FROM supplier_quotes WHERE material_id = '${materialId}'`)).rejects.toThrow();
      await expect(prisma.$executeRawUnsafe(`UPDATE supplier_quotes SET purchase_price = 1 WHERE material_id = '${materialId}'`)).rejects.toThrow();
    });
    it('hủy báo giá (có lý do) – báo giá vẫn còn, bị loại khỏi so sánh', async () => {
      const m = await http().get(`/api/materials/${materialId}`).expect(200);
      const q = m.body.quotes.find((x: { supplierId: string }) => x.supplierId === supplierB);
      await http().post(`/api/supplier-quotes/${q.id}/void`).send({ reason: '' }).expect(400);
      await http().post(`/api/supplier-quotes/${q.id}/void`).send({ reason: 'NCC báo nhầm giá' }).expect(201);
      await http().post(`/api/supplier-quotes/${q.id}/void`).send({ reason: 'lần 2' }).expect(400);
      const c = await http().get(`/api/materials/${materialId}/supplier-comparison`).expect(200);
      expect(c.body.rows.map((r: { supplier: { id: string } }) => r.supplier.id)).toEqual([supplierA]);
      expect(c.body.rows[0].unitCost).toBe('9900000');
    });
    it('giá thị trường / đã thầu chỉ ghi là THAM KHẢO, không thành báo giá', async () => {
      await http().post(`/api/materials/${materialId}/price-references`).send({
        priceType: 'MARKET_REFERENCE', unitPrice: '12000000', effectiveDate: '2026-11-10', source: 'https://vi-du.vn/sp',
      }).expect(201);
      await http().post(`/api/materials/${materialId}/price-references`).send({
        priceType: 'PURCHASE', unitPrice: '1', effectiveDate: '2026-11-10', source: 'x',
      }).expect(400);
      const m = await http().get(`/api/materials/${materialId}`).expect(200);
      expect(m.body.quotes).toHaveLength(3);
      expect(m.body.priceHistory.some((h: { priceType: string; unitCost: unknown }) => h.priceType === 'MARKET_REFERENCE' && h.unitCost === null)).toBe(true);
    });
    it('không đổi đơn vị tính của vật tư đã có báo giá', async () => {
      const r = await http().put(`/api/materials/${materialId}`).send({ name: 'Switch PoE 24 cổng', unitId: unitMet }).expect(400);
      expect(r.body.message).toContain('không đổi đơn vị');
    });
  });

  describe('Import SatiGroup Estimate', () => {
    let projectId: string;
    let documentId: string;
    let batchId: string;
    const mapping = {
      A: 'line_no', B: 'description', C: 'origin', D: 'unit', E: 'quantity', F: 'selling_unit_price', G: 'selling_amount',
      H: 'purchase_unit_price', I: 'purchase_amount', J: 'note', K: 'market_unit_price',
    };

    beforeAll(async () => {
      projectId = (await http().post('/api/projects').send({ name: 'Dự án kiểm thử import (MẪU)' }).expect(201)).body.id;
      documentId = (await http().post(`/api/projects/${projectId}/documents`).field('category', 'BOQ').attach('file', importXlsx).expect(201)).body.id;
    });

    it('báo lỗi rõ khi mapping sai (trùng vai trò, thiếu cột mô tả)', async () => {
      const base = { projectId, documentId, versionNo: 1, sheetName: 'Bao gia', headerRow: 3, dataStartRow: 4 };
      const r1 = await http().post('/api/imports').send({ ...base, columnMapping: { A: 'line_no', B: 'description', C: 'description' } }).expect(400);
      expect(r1.body.message).toContain('nhiều cột');
      const r2 = await http().post('/api/imports').send({ ...base, columnMapping: { A: 'line_no' } }).expect(400);
      expect(r2.body.message).toContain('Mô tả');
    });

    (PROCESSOR ? it : it.skip)('xem trước: tách giá bán/nhập/thị trường, phát hiện #REF!, nhóm, dòng gộp, dòng tổng', async () => {
      const r = await http().post('/api/imports').send({
        projectId, documentId, versionNo: 1, sheetName: 'Bao gia', headerRow: 3, dataStartRow: 4, columnMapping: mapping,
      }).expect(201);
      batchId = r.body.id;
      expect(r.body.status).toBe('DRAFT');
      const rows = Object.fromEntries(r.body.rows.map((x: { rowNumber: number }) => [x.rowNumber, x]));
      expect(rows[4].isGroup).toBe(true);
      expect(rows[5].mergedRows).toEqual([6]);
      expect(rows[5].parsed.numbers.purchase_unit_price).toBe('1350000.0000');
      expect(rows[5].parsed.numbers.selling_unit_price).toBe('1890000.0000');
      expect(rows[5].parsed.numbers.market_unit_price).toBe('4400000.0000');
      expect(rows[5].decision).toBe('CREATE_NEW');
      expect(rows[9].errors[0].message).toContain('#REF!');
      expect(rows[9].decision).toBe('SKIP');
      expect(rows[11].warnings.map((w: { message: string }) => w.message).join()).toMatch(/HT.*chưa có trong danh mục/);
      expect(rows[11].warnings.map((w: { message: string }) => w.message).join()).toContain('≠');
      expect(r.body.summary.skippedRows).toEqual([{ row: 13, reason: expect.any(String) }]);
      // Chưa ghi gì vào thư viện
      expect(await prisma.material.count({ where: { name: { contains: 'MẪU' } } })).toBe(0);
    });

    (PROCESSOR ? it : it.skip)('xác nhận: tạo vật tư, ghi giá nhập thành báo giá IMPORT, giá thị trường chỉ tham khảo', async () => {
      await http().post(`/api/imports/${batchId}/confirm`).send({ recordPurchasePrices: true, quoteDate: '2026-10-21', priceIncludesVat: true }).expect(400);
      const r = await http().post(`/api/imports/${batchId}/confirm`).send({
        recordPurchasePrices: true, supplierId: supplierA, quoteDate: '2026-10-21', priceIncludesVat: true, vatRate: '0.08',
        costBasis: 'EX_VAT', recordReferencePrices: true, categoryId: catTb,
        decisions: [{ rowNumber: 11, decision: 'SKIP' }],
      }).expect(201);
      expect(r.body.result).toMatchObject({ created: 4, linked: 0, quotes: 3 });
      const loa = await prisma.material.findFirst({ where: { name: 'Loa hộp 40W MẪU-540' }, include: { quotes: true, priceHistory: true } });
      expect(loa?.specification).toBe('Model: MAU-540\nCông suất: 40W');
      expect(loa?.categoryId).toBe(catTb);
      expect(loa?.quotes[0].sourceType).toBe('IMPORT');
      expect(loa?.quotes[0].unitCost.toString()).toBe('1250000'); // 1.350.000 đã gồm VAT 8%
      const types = loa!.priceHistory.map((h) => h.priceType).sort();
      expect(types).toEqual(['MARKET_REFERENCE', 'PURCHASE', 'SELLING_REFERENCE']);
      // Dòng #REF! bỏ qua, không có giá trị tiền nào từ ô lỗi
      expect(await prisma.material.count({ where: { name: 'Thiết bị lỗi MẪU' } })).toBe(0);
      await http().post(`/api/imports/${batchId}/confirm`).send({ quoteDate: '2026-10-21' }).expect(409);
    });

    (PROCESSOR ? it : it.skip)('import lần 2 cùng file: tự nhận ra vật tư đã có (LINK_EXISTING), không tạo trùng', async () => {
      const r = await http().post('/api/imports').send({
        projectId, documentId, versionNo: 1, sheetName: 'Bao gia', headerRow: 3, dataStartRow: 4, columnMapping: mapping,
      }).expect(201);
      const row5 = r.body.rows.find((x: { rowNumber: number }) => x.rowNumber === 5);
      expect(row5.decision).toBe('LINK_EXISTING');
      expect(row5.matchedMaterial.name).toBe('Loa hộp 40W MẪU-540');
      await http().post(`/api/imports/${r.body.id}/cancel`).expect(201);
      await http().post(`/api/imports/${r.body.id}/cancel`).expect(409);
      const list = await http().get('/api/imports').query({ projectId }).expect(200);
      expect(list.body.map((b: { status: string }) => b.status).sort()).toEqual(['CANCELLED', 'CONFIRMED']);
    });

    (PROCESSOR && SAMPLE && fs.existsSync(SAMPLE) ? it : it.skip)('file mẫu SatiGroup thật: sheet 21.10 xem trước được, có lỗi được phát hiện', async () => {
      const doc = await http().post(`/api/projects/${projectId}/documents`).field('category', 'BOQ')
        .attach('file', fs.readFileSync(SAMPLE!), { filename: 'sample-satigroup.xlsx' }).expect(201);
      const r = await http().post('/api/imports').send({
        projectId, documentId: doc.body.id, versionNo: 1, sheetName: '21.10', headerRow: 3, dataStartRow: 4,
        columnMapping: { ...mapping, J: 'ignore', M: 'note' },
      }).expect(201);
      const s = r.body.summary;
      expect(s.items).toBeGreaterThan(50);
      expect(s.groups).toBeGreaterThan(0);
      expect(s.mergedContinuationRows).toBeGreaterThan(0);
      expect(s.withPurchasePrice).toBeGreaterThan(20);
      const r5 = r.body.rows.find((x: { rowNumber: number }) => x.rowNumber === 5);
      expect(r5.parsed.numbers.purchase_unit_price).toBe('1350000.0000');
      await http().post(`/api/imports/${r.body.id}/cancel`).expect(201);
    });
  });
});
