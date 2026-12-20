import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { authed } from './auth-helper';
import { ELECTRICAL_CHECK_TEXT } from '@sati/shared-types';
import { resetEnvCache } from '../src/config/env';

/**
 * Sprint 8 – Đọc bản vẽ CAD (DXF/DWG) và tạo dòng BOQ từ số liệu bản vẽ.
 * Cần document-processor (DOCUMENT_PROCESSOR_URL_TEST). Bản vẽ mẫu: services/document-processor/tests/make_dxf_fixture.py
 * (mm; tường 7 m, phòng 5×4 m = 20 m², 3 ổ cắm O_CAM + 2 đèn DEN_LED trên layer E_DIEN).
 */
const repoRoot = path.resolve(__dirname, '..', '..', '..');
const hasProcessor = !!process.env.DOCUMENT_PROCESSOR_URL_TEST;
const fixture = (name: string) => fs.readFileSync(path.join(__dirname, 'fixtures', name));

describe('Sprint 8 – Bản vẽ CAD', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let projectId: string;
  let elecCat: string;
  let netCat: string;
  let dxfDoc: string;
  let analysisId: string;
  const http = () => authed(app.getHttpServer());
  const base = () => `/api/projects/${projectId}`;
  const upload = async (buf: Buffer, filename: string) =>
    (await http().post(`${base()}/documents`).field('isConfidential', 'false').field('category', 'DRAWING').attach('file', buf, { filename, contentType: 'application/octet-stream' }).expect(201)).body.id as string;

  beforeAll(async () => {
    const envFile = path.join(repoRoot, '.env');
    if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
    process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
    process.env.STORAGE_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'sati-storage-'));
    process.env.DOCUMENT_PROCESSOR_URL = process.env.DOCUMENT_PROCESSOR_URL_TEST ?? 'http://127.0.0.1:59999';
    process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    resetEnvCache();
    const { AppModule } = await import('../src/app.module');
    const { configureApp } = await import('../src/bootstrap');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_TEST } } });

    projectId = (await http().post('/api/projects').send({ name: 'Căn hộ mẫu (MẪU S8)', scopeOfWork: 'Điện, mạng theo bản vẽ' }).expect(201)).body.id;
    await http().post(`${base()}/boq`).send({}).expect(201);
    const ds = (await http().get('/api/disciplines').expect(200)).body as { id: string; code: string }[];
    elecCat = (await http().post(`${base()}/boq/categories`).send({ disciplineId: ds.find((d) => d.code === 'ELECTRICAL')!.id, name: 'Điện theo bản vẽ' }).expect(201)).body.id;
    netCat = (await http().post(`${base()}/boq/categories`).send({ disciplineId: ds.find((d) => d.code === 'NETWORK_IT')!.id, name: 'Mạng theo bản vẽ' }).expect(201)).body.id;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await app?.close();
  });

  it('chỉ phân tích file .dxf/.dwg', async () => {
    const pdfId = await upload(Buffer.from('%PDF-1.4\n%%EOF'), 'ghi-chu.pdf');
    const r = await http().post(`${base()}/documents/${pdfId}/versions/1/cad-analysis`).expect(400);
    expect(r.body.message).toMatch(/\.dxf hoặc \.dwg/);
  });

  it('phân tích DXF: đơn vị, block, chiều dài, diện tích, chữ, kích thước – lưu kết quả', async () => {
    if (!hasProcessor) return;
    dxfDoc = await upload(fixture('cad_sample.dxf'), 'mat-bang-tang-1.dxf');
    const a = (await http().post(`${base()}/documents/${dxfDoc}/versions/1/cad-analysis`).expect(201)).body;
    analysisId = a.id;
    expect(a).toMatchObject({ documentId: dxfDoc, documentVersionNo: 1, fileName: 'mat-bang-tang-1.dxf', sourceFormat: 'DXF', unitName: 'mm', documentTitle: expect.any(String), boqLinks: [] });
    expect(Number(a.toMeter)).toBe(0.001);
    expect(a.result.blocks).toEqual([{ block: 'DEN_LED', layer: 'E_DIEN', count: 2 }, { block: 'O_CAM', layer: 'E_DIEN', count: 3 }]);
    const len = Object.fromEntries(a.result.lengths.map((l: { layer: string; lengthM: number }) => [l.layer, l.lengthM]));
    expect(len).toMatchObject({ TUONG: 7, PHONG: 18, ONG_NUOC: 1.5708 });
    expect(a.result.areas).toEqual([{ layer: 'PHONG', count: 1, area: 20000000, areaM2: 20 }]);
    expect(a.result.texts.map((t: { text: string }) => t.text)).toContain('PHÒNG KHÁCH');
    expect(a.result.dimensions[0].measurement).toBe(3000);

    const list = (await http().get(`${base()}/cad-analyses`).expect(200)).body;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: analysisId, summary: { blocks: 5, blockTypes: 2, lengthLayers: 3, areaLayers: 1, texts: 2, dimensions: 1, units: 'mm' }, boqLinks: 0 });
    expect(list[0].result).toBeUndefined();
  });

  it('kết quả phân tích chỉ ghi thêm: không sửa/xóa được; phân tích lại tạo bản ghi mới', async () => {
    if (!analysisId) return;
    await expect(prisma.$executeRawUnsafe(`UPDATE cad_analyses SET file_name = 'x' WHERE id = '${analysisId}'`)).rejects.toThrow();
    await expect(prisma.$executeRawUnsafe(`DELETE FROM cad_analyses WHERE id = '${analysisId}'`)).rejects.toThrow();
    const again = (await http().post(`${base()}/documents/${dxfDoc}/versions/1/cad-analysis`).expect(201)).body;
    expect(again.id).not.toBe(analysisId);
    expect((await http().get(`${base()}/cad-analyses`).expect(200)).body).toHaveLength(2);
  });

  it('đưa số liệu vào BOQ: khối lượng do máy chủ tính lại, ghi nguồn bản vẽ, trạng thái nháp, cảnh báo điện', async () => {
    if (!analysisId) return;
    const r = (await http().post(`${base()}/cad-analyses/${analysisId}/to-boq`).send({
      lines: [
        // quantity gửi từ trình duyệt bị bỏ qua
        { kind: 'BLOCK_COUNT', layer: 'E_DIEN', block: 'O_CAM', categoryId: elecCat, itemType: 'MATERIAL', name: 'Ổ cắm đôi 3 chấu', quantity: 999 },
        { kind: 'LAYER_LENGTH', layer: 'TUONG', categoryId: netCat, itemType: 'MATERIAL', name: 'Ống luồn dây mạng dọc tường', factor: '1.1', factorConfirmed: true, note: 'Hệ số 1,1 cho đoạn lên xuống' },
        { kind: 'CLOSED_AREA', layer: 'PHONG', categoryId: netCat, itemType: 'SERVICE', name: 'Vệ sinh mặt bằng sau thi công' },
      ],
    }).expect(201)).body;
    expect(r.items).toHaveLength(3);
    const [socket, conduit, floor] = r.items;
    expect(socket).toMatchObject({ sourceType: 'DRAWING', status: 'DRAFT', formulaType: 'DRAWING', unitName: 'cái', costSource: 'NONE', unitCost: null });
    expect(Number(socket.quantity)).toBe(3);
    expect(socket.note).toContain('đếm 3 block "O_CAM" trên layer E_DIEN');
    expect(socket.note).toContain(ELECTRICAL_CHECK_TEXT);
    expect(Number(conduit.quantity)).toBeCloseTo(7.7, 4);
    expect(conduit.unitName).toBe('m');
    expect(conduit.note).toContain('7000 mm = 7 m');
    expect(conduit.note).toContain('Hệ số 1,1');
    expect(conduit.note).not.toContain(ELECTRICAL_CHECK_TEXT);
    expect(Number(floor.quantity)).toBe(20);
    expect(floor.unitName).toBe('m2');

    const sources = await prisma.boqItemSource.findMany({ where: { itemId: { in: r.items.map((i: { id: string }) => i.id) } } });
    expect(sources).toHaveLength(3);
    for (const s of sources) {
      expect(s).toMatchObject({ sourceType: 'DRAWING', documentId: dxfDoc, documentVersionNo: 1, fileName: 'mat-bang-tang-1.dxf', cadAnalysisId: analysisId, verificationStatus: 'USER_CONFIRMED' });
    }
    expect(sources.map((s) => s.reference).sort()).toEqual(['Block "O_CAM" · layer E_DIEN', 'Chiều dài · layer TUONG', 'Diện tích polyline kín · layer PHONG']);
    expect(r.analysis.boqLinks).toHaveLength(3);
    const audit = await prisma.auditLog.findFirst({ where: { entityType: 'cad_analysis', entityId: analysisId, action: 'TO_BOQ' } });
    expect(audit).toBeTruthy();
  });

  it('từ chối số liệu không có trong kết quả, chọn trùng, nhóm của dự án khác – không tạo dòng nào', async () => {
    if (!analysisId) return;
    const before = await prisma.boqItem.count({ where: { sheet: { projectId } } });
    const send = (lines: unknown[]) => http().post(`${base()}/cad-analyses/${analysisId}/to-boq`).send({ lines });
    const ok = { kind: 'BLOCK_COUNT', layer: 'E_DIEN', block: 'DEN_LED', categoryId: elecCat, name: 'Đèn LED âm trần' };
    expect((await send([ok, { ...ok, block: 'KHONG_CO' }]).expect(400)).body.message).toMatch(/Không có Block "KHONG_CO"/);
    expect((await send([ok, ok]).expect(400)).body.message).toMatch(/chọn trùng/);
    await send([{ ...ok, block: undefined }]).expect(400);
    const other = (await http().post('/api/projects').send({ name: 'Dự án khác (MẪU S8)' }).expect(201)).body.id;
    await http().post(`/api/projects/${other}/boq`).send({}).expect(201);
    const ds = (await http().get('/api/disciplines').expect(200)).body as { id: string; code: string }[];
    const otherCat = (await http().post(`/api/projects/${other}/boq/categories`).send({ disciplineId: ds[0].id, name: 'Nhóm khác' }).expect(201)).body.id;
    expect((await send([{ ...ok, categoryId: otherCat }]).expect(400)).body.message).toMatch(/không thuộc BOQ/);
    await http().post(`/api/projects/${other}/cad-analyses/${analysisId}/to-boq`).send({ lines: [ok] }).expect(404);
    expect(await prisma.boqItem.count({ where: { sheet: { projectId } } })).toBe(before);
  });

  it('bản vẽ không ghi đơn vị: chiều dài/diện tích cần người dùng nhập và xác nhận hệ số; đếm block thì không cần', async () => {
    if (!hasProcessor) return;
    const doc = await upload(fixture('cad_unitless.dxf'), 'khong-don-vi.dxf');
    const a = (await http().post(`${base()}/documents/${doc}/versions/1/cad-analysis`).expect(201)).body;
    expect(a.unitName).toBeNull();
    expect(a.toMeter).toBeNull();
    expect(a.result.warnings.join(' ')).toMatch(/không ghi đơn vị/);
    const len = { kind: 'LAYER_LENGTH', layer: 'TUONG', categoryId: netCat, name: 'Máng cáp' };
    const url = `${base()}/cad-analyses/${a.id}/to-boq`;
    expect((await http().post(url).send({ lines: [len] }).expect(400)).body.message).toMatch(/không ghi đơn vị/);
    await http().post(url).send({ lines: [len], unitToMeter: '0.001', unitConfirmed: false }).expect(400);
    const r = (await http().post(url).send({ lines: [len, { kind: 'BLOCK_COUNT', layer: 'E_DIEN', block: 'DEN_LED', categoryId: elecCat, name: 'Đèn LED' }], unitToMeter: '0.001', unitConfirmed: true }).expect(201)).body;
    expect(Number(r.items[0].quantity)).toBe(7);
    expect(r.items[0].note).toMatch(/đơn vị do người dùng xác nhận: 1 đơn vị bản vẽ = 0.001 m/);
    expect(Number(r.items[1].quantity)).toBe(2);
    const blockOnly = (await http().post(url).send({ lines: [{ kind: 'BLOCK_COUNT', layer: 'E_DIEN', block: 'O_CAM', categoryId: elecCat, name: 'Ổ cắm' }] }).expect(201)).body;
    expect(Number(blockOnly.items[0].quantity)).toBe(3);
  });

  it('DWG: báo rõ khi máy chủ chưa có công cụ chuyển đổi', async () => {
    if (!hasProcessor) return;
    const health = await fetch(`${process.env.DOCUMENT_PROCESSOR_URL_TEST}/health`).then((r) => r.json() as Promise<{ capabilities: Record<string, boolean> }>);
    expect(health.capabilities.dxf).toBe(true);
    if (health.capabilities.dwg) return;
    const doc = await upload(Buffer.from('AC1032 gia lap dwg'), 'mat-bang.dwg');
    const r = await http().post(`${base()}/documents/${doc}/versions/1/cad-analysis`).expect(503);
    expect(r.body.message).toMatch(/chưa có công cụ chuyển DWG/);
    expect(await prisma.cadAnalysis.count({ where: { documentId: doc } })).toBe(0);
  });
});
