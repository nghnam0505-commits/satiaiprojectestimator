import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import ExcelJS from 'exceljs';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { authed } from './auth-helper';
import { resetEnvCache } from '../src/config/env';

/** Sprint 10 – nhập hàng loạt thư viện từ Excel (vật tư, nhà cung cấp, định mức, đơn giá nhân công). */
const repoRoot = path.resolve(__dirname, '..', '..', '..');

type Cell = string | number | Date | { formula: string; result?: unknown } | { error: string } | null;
async function xlsx(rows: Cell[][], opts: { sheet?: string; before?: Cell[][] } = {}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(opts.sheet ?? 'Dữ liệu');
  for (const r of opts.before ?? []) ws.addRow(r);
  for (const r of rows) ws.addRow(r as ExcelJS.CellValue[]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('Sprint 10 – Nhập thư viện từ Excel', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const http = () => authed(app.getHttpServer());
  const preview = (kind: string, buf: Buffer, fields: Record<string, string> = {}, name = 'thu-vien.xlsx') => {
    let req = http().post(`/api/library-imports/${kind}/preview`).attach('file', buf, { filename: name, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
    return req;
  };
  type Row = { row: number; action: string; reason: string | null; errors: { field: string; message: string }[]; warnings: { field: string; message: string }[]; canForceCreate: boolean; values: Record<string, string | null> };
  const byRow = (rows: Row[], n: number) => rows.find((r) => r.row === n)!;

  beforeAll(async () => {
    const envFile = path.join(repoRoot, '.env');
    if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
    process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
    resetEnvCache();
    const { AppModule } = await import('../src/app.module');
    const { configureApp } = await import('../src/bootstrap');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_TEST } } });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await app?.close();
  });

  it('file mẫu: sheet Dữ liệu chỉ có tiêu đề (không có dữ liệu mẫu), sheet Hướng dẫn mô tả cột', async () => {
    for (const kind of ['material', 'supplier', 'norm', 'labor-rate']) {
      const r = await http().get(`/api/library-imports/${kind}/template`).buffer(true).parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      }).expect(200);
      expect(r.headers['content-type']).toContain('spreadsheetml');
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(r.body as ArrayBuffer);
      expect(wb.worksheets.map((w) => w.name)).toEqual(['Dữ liệu', 'Hướng dẫn']);
      const data = wb.getWorksheet('Dữ liệu')!;
      expect(data.actualRowCount).toBe(1);
      expect(String(data.getRow(1).getCell(1).value)).toMatch(/\S/);
    }
    await http().get('/api/library-imports/khong-co/template').expect(404);
  });

  it('vật tư: xem trước chưa ghi gì; trùng mã bỏ qua, trùng tên cho chọn, lỗi không nhập', async () => {
    const units = (await http().get('/api/units').expect(200)).body as { id: string; name: string }[];
    const cai = units.find((u) => u.name === 'Cái')!;
    await http().post('/api/materials').send({ code: 'LI-OLD', name: 'Ổ cắm mạng LI (MẪU)', unitId: cai.id }).expect(201);
    await http().post('/api/materials').send({ name: 'Patch panel LI 24 cổng (MẪU)', unitId: cai.id }).expect(201);
    const before = await prisma.material.count();
    const buf = await xlsx([
      ['Mã vật tư *', 'Tên vật tư *', 'Đơn vị tính *', 'Nhóm vật tư', 'Bộ môn', 'Thương hiệu', 'Model'],
      ['li-cat6', 'Cáp Cat6 LI (MẪU)', 'cuộn LI', 'TB', 'Hạ tầng mạng và CNTT', 'Commscope', 'X1'],     // 2: tạo mới, đơn vị mới
      ['LI-OLD', 'Ổ cắm khác', 'Cái', null, null, null, null],                                         // 3: trùng mã → bỏ qua
      [null, 'Patch panel LI 24 cổng (MẪU)', 'Cái', null, null, null, null],                           // 4: trùng tên → bỏ qua, cho phép tạo
      [null, 'Thiếu đơn vị LI', null, null, null, null, null],                                         // 5: lỗi
      [null, null, null, null, null, null, null],                                                       // trống → bỏ
      ['LI-CAT6', 'Cáp trùng mã trong file', 'm', null, null, null, null],                             // 7: trùng mã trong file → lỗi
      ['LI-ERR', { formula: '1/0', result: { error: '#DIV/0!' } }, 'm', null, 'Bộ môn lạ', null, null], // 8: ô lỗi
      [null, 'Ống luồn LI (MẪU)', 'm', 'không-có-nhóm', null, null, null],                              // 9: tạo, cảnh báo nhóm
    ]);
    const p = (await preview('material', buf).expect(201)).body;
    expect(p.status).toBe('DRAFT');
    expect(p.mapping).toMatchObject({ code: 'A', name: 'B', unit: 'C', category: 'D', discipline: 'E', brand: 'F', model: 'G' });
    const rows = p.rows as Row[];
    expect(rows.map((r) => [r.row, r.action])).toEqual([[2, 'CREATE'], [3, 'SKIP'], [4, 'SKIP'], [5, 'ERROR'], [7, 'ERROR'], [8, 'ERROR'], [9, 'CREATE']]);
    expect(byRow(rows, 2).values).toMatchObject({ code: 'LI-CAT6', discipline: 'NETWORK_IT' });
    expect(byRow(rows, 2).warnings[0].message).toMatch(/chưa có – sẽ được tạo/);
    expect(byRow(rows, 3).reason).toMatch(/LI-OLD đã có.*không ghi đè/);
    expect(byRow(rows, 4)).toMatchObject({ canForceCreate: true });
    expect(byRow(rows, 5).errors[0].message).toMatch(/Thiếu "Đơn vị tính"/);
    expect(byRow(rows, 7).errors[0].message).toMatch(/Trùng mã với dòng 2/);
    expect(byRow(rows, 8).errors.map((e) => e.message).join()).toMatch(/#DIV\/0!/);
    expect(byRow(rows, 9).warnings.map((w) => w.message).join()).toMatch(/Không có nhóm/);
    expect(p.summary).toMatchObject({ create: 2, skip: 2, error: 3 });
    expect(await prisma.material.count()).toBe(before); // chưa ghi gì

    // chọn "vẫn tạo" dòng không trùng tên → từ chối
    await http().post(`/api/library-imports/material/${p.id}/confirm`).send({ forceCreateRows: [3] }).expect(400);
    const c = (await http().post(`/api/library-imports/material/${p.id}/confirm`).send({ forceCreateRows: [4], excludeRows: [9] }).expect(201)).body;
    expect(c.result).toMatchObject({ created: 2, skipped: 2, errors: 3, unitsCreated: ['cuộn LI'] });
    const m = await prisma.material.findUniqueOrThrow({ where: { code: 'LI-CAT6' }, include: { unit: true, category: true, brand: true } });
    expect(m).toMatchObject({ name: 'Cáp Cat6 LI (MẪU)', disciplineCode: 'NETWORK_IT', model: 'X1' });
    expect(m.unit.name).toBe('cuộn LI');
    expect(m.category?.code).toBe('TB');
    expect(m.brand?.name).toBe('Commscope');
    expect(await prisma.material.count({ where: { name: 'Patch panel LI 24 cổng (MẪU)', deletedAt: null } })).toBe(2);
    expect(await prisma.material.count({ where: { name: 'Ống luồn LI (MẪU)' } })).toBe(0);
    expect((await prisma.material.findUniqueOrThrow({ where: { code: 'LI-OLD' } })).name).toBe('Ổ cắm mạng LI (MẪU)'); // không ghi đè
    const audit = await prisma.auditLog.findFirst({ where: { entityType: 'material', entityId: m.id, action: 'CREATE' } });
    expect((audit!.after as { source: string }).source).toBe('Nhập Excel thu-vien.xlsx / sheet "Dữ liệu" / dòng 2');
    await http().post(`/api/library-imports/material/${p.id}/confirm`).send({}).expect(409);
    const list = (await http().get('/api/library-imports/material').expect(200)).body;
    expect(list[0]).toMatchObject({ id: p.id, status: 'CONFIRMED' });
  });

  it('tiêu đề khác mẫu ở dòng 3: tự nhận theo tên cột; chọn lại cột; thiếu cột bắt buộc → không nhập', async () => {
    const buf = await xlsx([['STT', 'Tên hàng', 'ĐVT', 'Hãng SX'], [1, 'Đầu bấm RJ45 LI (MẪU)', 'Cái', 'AMP']], { before: [['BẢNG VẬT TƯ'], []] });
    const p = (await preview('material', buf, { headerRow: '3' }).expect(201)).body;
    expect(p.mapping).toEqual({ name: 'B', unit: 'C', brand: 'D' });
    expect((p.rows as Row[])[0]).toMatchObject({ row: 4, action: 'CREATE' });
    // Người dùng chọn lại: tên ở cột D → mỗi trường một cột
    const p2 = (await preview('material', buf, { headerRow: '3', mapping: JSON.stringify({ name: 'D', unit: 'C' }) }).expect(201)).body;
    expect((p2.rows as Row[])[0].values.name).toBe('AMP');
    await preview('material', buf, { headerRow: '3', mapping: JSON.stringify({ name: 'B', unit: 'B' }) }).expect(400);
    await preview('material', buf, { headerRow: '3', mapping: JSON.stringify({ name: 'Z', unit: 'C' }) }).expect(400);
    const p3 = (await preview('material', buf, { headerRow: '3', mapping: JSON.stringify({ name: 'B' }) }).expect(201)).body;
    expect(p3).toMatchObject({ status: 'CANCELLED', summary: { missingRequired: ['Đơn vị tính'] } });
    await http().post(`/api/library-imports/material/${p3.id}/confirm`).send({}).expect(409);
    await preview('material', Buffer.from('không phải excel'), {}, 'a.xlsx').expect(400);
    await preview('material', buf, {}, 'a.csv').expect(400);
  });

  it('nhà cung cấp: MST đã có bỏ qua, email sai báo lỗi, mã NCC tự sinh', async () => {
    await http().post('/api/suppliers').send({ name: 'NCC LI có sẵn (MẪU)', taxCode: '0300000001' }).expect(201);
    const buf = await xlsx([
      ['Tên nhà cung cấp', 'Mã số thuế', 'Email', 'Điện thoại'],
      ['NCC LI mới (MẪU)', '0300000002', 'baogia@ncc.vn', '0281234567'],
      ['NCC trùng MST', '0300 000 001', null, null],
      ['NCC email sai', null, 'khong-phai-email', null],
    ]);
    const p = (await preview('supplier', buf).expect(201)).body;
    expect((p.rows as Row[]).map((r) => r.action)).toEqual(['CREATE', 'SKIP', 'ERROR']);
    expect((p.rows as Row[])[2].errors[0].message).toMatch(/Email không hợp lệ/);
    const c = (await http().post(`/api/library-imports/supplier/${p.id}/confirm`).send({}).expect(201)).body;
    expect(c.result).toMatchObject({ created: 1, skipped: 1, errors: 1 });
    const s = await prisma.supplier.findFirstOrThrow({ where: { taxCode: '0300000002' } });
    expect(s).toMatchObject({ name: 'NCC LI mới (MẪU)', email: 'baogia@ncc.vn', phone: '0281234567' });
    expect(s.code).toMatch(/^NCC-/);
  });

  it('định mức: mã mới tạo; mã có sẵn khác giá trị → phiên bản mới chưa xác nhận; giống hệt → bỏ qua', async () => {
    const n = (await http().post('/api/norms').send({ code: 'LI-DM1', name: 'Cáp cho 1 điểm', normType: 'MATERIAL', value: '30', unit: 'm', baseUnit: 'điểm', referenceSource: 'Kinh nghiệm' }).expect(201)).body;
    await http().post(`/api/norms/${n.id}/confirm`).send({ confirmedBy: 'Kỹ sư A' }).expect(201);
    await http().post('/api/norms').send({ code: 'LI-DM2', name: 'Hao hụt cáp', normType: 'WASTE', value: '0.05', unit: 'm', baseUnit: 'm' }).expect(201);
    const buf = await xlsx([
      ['Mã định mức', 'Tên định mức', 'Loại định mức', 'Giá trị', 'Đơn vị kết quả', 'Đơn vị cơ sở', 'Nguồn tham chiếu'],
      ['LI-DM1', 'Cáp cho 1 điểm', 'Định mức vật tư', '35', 'm', 'điểm', 'Thống kê 2026'],
      ['li-dm2', 'Hao hụt cáp', 'WASTE', 0.05, 'm', 'm', null],
      ['LI-DM3', 'Công kéo cáp', 'nhân công', '0,02', 'công', 'm', 'Định mức nội bộ'],
      ['LI-DM4', 'Loại sai', 'abc', '1', 'm', 'm', null],
      ['LI-DM5', 'Giá trị 0', 'MATERIAL', 0, 'm', 'm', null],
    ]);
    const p = (await preview('norm', buf).expect(201)).body;
    const rows = p.rows as Row[];
    expect(rows.map((r) => r.action)).toEqual(['NEW_VERSION', 'SKIP', 'CREATE', 'ERROR', 'ERROR']);
    expect(rows[0].reason).toMatch(/phiên bản 2, chờ xác nhận/);
    expect(rows[2].values).toMatchObject({ normType: 'LABOR', value: '0.02' });
    expect(rows[3].errors[0].message).toMatch(/không hợp lệ/);
    expect(rows[4].errors[0].message).toMatch(/lớn hơn 0/);
    const c = (await http().post(`/api/library-imports/norm/${p.id}/confirm`).send({}).expect(201)).body;
    expect(c.result).toMatchObject({ created: 1, newVersions: 1, skipped: 1, errors: 2 });
    const v = await prisma.norm.findMany({ where: { code: 'LI-DM1' }, orderBy: { version: 'asc' } });
    expect(v.map((x) => [x.version, x.value.toString(), x.isActive, !!x.confirmedAt])).toEqual([[1, '30', false, true], [2, '35', true, false]]);
  });

  it('đơn giá nhân công: bắt buộc nguồn, đọc "1.250.000" và ngày dd/mm/yyyy', async () => {
    const buf = await xlsx([
      ['Mã đơn giá', 'Tên công việc', 'Đơn vị tính', 'Đơn giá (VND)', 'Nguồn đơn giá', 'Hiệu lực từ'],
      ['LI-NC1', 'Lắp tủ rack', 'tủ', '1.250.000', 'Hợp đồng tổ đội 05/2026', '15/01/2026'],
      ['LI-NC2', 'Kéo cáp', 'm', 8000, null, null],
      ['LI-NC3', 'Bấm đầu', 'đầu', '12abc', 'HĐ 06', '31/02/2026'],
      ['LI-NC4', 'Đi ống', 'm', 9500, 'HĐ 07', new Date(Date.UTC(2026, 1, 1))],
    ]);
    const p = (await preview('labor-rate', buf).expect(201)).body;
    const rows = p.rows as Row[];
    expect(rows.map((r) => r.action)).toEqual(['CREATE', 'ERROR', 'ERROR', 'CREATE']);
    expect(rows[0].values).toMatchObject({ rate: '1250000', effectiveFrom: '2026-01-15' });
    expect(rows[1].errors[0].message).toMatch(/Nguồn đơn giá/);
    expect(rows[2].errors.map((e) => e.message).join(' | ')).toMatch(/không phải số.*không có thật|không có thật.*không phải số/);
    expect(rows[3].values.effectiveFrom).toBe('2026-02-01');
    await http().post(`/api/library-imports/labor-rate/${p.id}/confirm`).send({ excludeRows: [2, 5] }).expect(400); // còn 0 dòng
    const c = (await http().post(`/api/library-imports/labor-rate/${p.id}/confirm`).send({}).expect(201)).body;
    expect(c.result).toMatchObject({ created: 2, errors: 2 });
    const r = await prisma.laborRate.findFirstOrThrow({ where: { code: 'LI-NC1' } });
    expect(r.rate.toString()).toBe('1250000');
    expect(r.confirmedAt).toBeNull(); // phải xác nhận mới dùng trong BOQ
    // Hủy phiên nháp
    const p2 = (await preview('labor-rate', buf).expect(201)).body;
    await http().post(`/api/library-imports/labor-rate/${p2.id}/cancel`).expect(201);
    await http().post(`/api/library-imports/labor-rate/${p2.id}/confirm`).send({}).expect(409);
    // Phiên của loại khác không đọc được qua đường dẫn này
    await http().get(`/api/library-imports/norm/${p2.id}`).expect(404);
  });
});
