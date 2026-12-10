import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { authed } from './auth-helper';
import { resetEnvCache } from '../src/config/env';

const repoRoot = path.resolve(__dirname, '..', '..', '..');
const sampleXlsx = path.join(repoRoot, 'services', 'document-processor', 'tests', 'fixtures', 'boq_sample.xlsx');
let storageRoot: string;

async function createApp(): Promise<INestApplication> {
  // Import động để biến môi trường được đặt trước khi module đọc cấu hình
  const { AppModule } = await import('../src/app.module');
  const { configureApp } = await import('../src/bootstrap');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}

describe('SATI API – Sprint 1 (integration, PostgreSQL thật)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const envFile = path.join(repoRoot, '.env');
    if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
    process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
    storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sati-storage-'));
    process.env.STORAGE_ROOT = storageRoot;
    process.env.MAX_UPLOAD_MB = '5';
    process.env.DOCUMENT_PROCESSOR_URL = process.env.DOCUMENT_PROCESSOR_URL_TEST ?? 'http://127.0.0.1:59999';
    resetEnvCache();
    app = await createApp();
  });

  afterAll(async () => {
    await app?.close();
    fs.rmSync(storageRoot, { recursive: true, force: true });
  });

  const http = () => authed(app.getHttpServer());
  let customerId: string;
  let contactId: string;
  let projectId: string;
  let projectCode: string;
  let documentId: string;

  it('health: database và storage hoạt động', async () => {
    const r = await http().get('/api/health').expect(200);
    expect(r.body.checks.database.ok).toBe(true);
    expect(r.body.checks.storage.ok).toBe(true);
  });

  describe('Khách hàng', () => {
    it('tạo khách hàng, mã tự sinh', async () => {
      const r = await http().post('/api/customers').send({ name: 'Trung tâm Phát triển Quỹ đất', customerType: 'GOVERNMENT' }).expect(201);
      expect(r.body.code).toMatch(/^KH-\d{4}$/);
      customerId = r.body.id;
    });
    it('báo lỗi tiếng Việt khi thiếu tên', async () => {
      const r = await http().post('/api/customers').send({ name: '' }).expect(400);
      expect(r.body.message).toBe('Dữ liệu không hợp lệ');
      expect(r.body.errors[0].field).toBe('name');
    });
    it('thêm người liên hệ chính', async () => {
      const r = await http().post(`/api/customers/${customerId}/contacts`).send({ fullName: 'Nguyễn Văn A', phone: '0900000000', isPrimary: true }).expect(201);
      contactId = r.body.id;
    });
    it('sửa khách hàng (PUT) và tìm kiếm', async () => {
      await http().put(`/api/customers/${customerId}`).send({ name: 'Trung tâm Phát triển Quỹ đất tỉnh', customerType: 'GOVERNMENT', taxCode: '4200000000' }).expect(200);
      const r = await http().get('/api/customers').query({ search: 'quỹ đất' }).expect(200);
      expect(r.body).toHaveLength(1);
      expect(r.body[0].contacts[0].fullName).toBe('Nguyễn Văn A');
    });
  });

  describe('Dự án', () => {
    it('tạo dự án với mã tự sinh DA-YYYY-NNNN, tiền dạng Decimal', async () => {
      const r = await http()
        .post('/api/projects')
        .send({
          name: 'Cải tạo văn phòng làm việc', customerId, contactId, location: 'Khánh Hòa', areaM2: '350.5',
          floors: 2, budgetVnd: '2900000000', startDate: '2026-12-01', expectedEndDate: '2027-01-15', managerName: 'Luân',
          projectGroup: 'Nội thất + M&E',
        })
        .expect(201);
      expect(r.body.code).toMatch(new RegExp(`^DA-${new Date().getFullYear()}-\\d{4}$`));
      expect(r.body.status).toBe('DRAFT');
      expect(r.body.budgetVnd).toBe('2900000000');
      expect(r.body.areaM2).toBe('350.5');
      projectId = r.body.id;
      projectCode = r.body.code;
    });
    it('mã dự án không trùng khi tạo đồng thời', async () => {
      const rs = await Promise.all(Array.from({ length: 5 }, (_, i) => http().post('/api/projects').send({ name: `Song song ${i}` })));
      const codes = rs.map((r) => r.body.code);
      expect(new Set(codes).size).toBe(5);
    });
    it('từ chối người liên hệ không thuộc khách hàng', async () => {
      const other = await http().post('/api/customers').send({ name: 'Khách khác' }).expect(201);
      await http().post('/api/projects').send({ name: 'X', customerId: other.body.id, contactId }).expect(400);
    });
    it('sửa thông tin dự án', async () => {
      const r = await http().put(`/api/projects/${projectId}`).send({ name: 'Cải tạo văn phòng làm việc – giai đoạn 1', customerId, budgetVnd: '3000000000.5' }).expect(200);
      expect(r.body.budgetVnd).toBe('3000000000.5');
      expect(r.body.contactId).toBeNull();
    });
    it('tìm kiếm theo tên, mã và khách hàng', async () => {
      for (const q of ['giai đoạn 1', projectCode, 'quỹ đất']) {
        const r = await http().get('/api/projects').query({ search: q }).expect(200);
        expect(r.body.items.map((p: { id: string }) => p.id)).toContain(projectId);
      }
    });
    it('chuyển trạng thái hợp lệ và ghi lịch sử', async () => {
      await http().post(`/api/projects/${projectId}/status`).send({ status: 'INFORMATION_COMPLETED', note: 'Đủ thông tin' }).expect(201);
      const r = await http().get(`/api/projects/${projectId}`).expect(200);
      expect(r.body.status).toBe('INFORMATION_COMPLETED');
      expect(r.body.statusHistory).toHaveLength(2);
    });
    it('chặn chuyển trạng thái nhảy cóc', async () => {
      const r = await http().post(`/api/projects/${projectId}/status`).send({ status: 'AWARDED' }).expect(400);
      expect(r.body.message).toContain('Không thể chuyển');
    });
    it('audit log ghi lại tạo/sửa/đổi trạng thái', async () => {
      const r = await http().get(`/api/projects/${projectId}/history`).expect(200);
      const actions = r.body.map((a: { action: string }) => a.action);
      expect(actions).toEqual(expect.arrayContaining(['CREATE', 'UPDATE', 'STATUS_CHANGE']));
    });
    it('không xóa được khách hàng đang có dự án', async () => {
      await http().delete(`/api/customers/${customerId}`).expect(409);
    });
  });

  describe('Tài liệu', () => {
    it('tải lên file PDF tên tiếng Việt, lưu checksum', async () => {
      const r = await http()
        .post(`/api/projects/${projectId}/documents`)
        .field('category', 'DRAWING')
        .field('isConfidential', 'true')
        .attach('file', Buffer.from('%PDF-1.4 test bản vẽ'), { filename: 'Bản vẽ mặt bằng tầng 1.pdf', contentType: 'application/pdf' })
        .expect(201);
      expect(r.body.title).toBe('Bản vẽ mặt bằng tầng 1.pdf');
      expect(r.body.isConfidential).toBe(true);
      expect(r.body.latestVersion.sha256).toHaveLength(64);
      expect(r.body.latestVersion.sizeBytes).toBe(String(Buffer.byteLength('%PDF-1.4 test bản vẽ')));
      documentId = r.body.id;
      expect(fs.existsSync(path.join(storageRoot, r.body.latestVersion.storagePath))).toBe(true);
    });
    it('từ chối định dạng không cho phép', async () => {
      const r = await http().post(`/api/projects/${projectId}/documents`).attach('file', Buffer.from('MZ'), 'setup.exe').expect(400);
      expect(r.body.message).toContain('Định dạng file không được hỗ trợ');
    });
    it('từ chối file vượt dung lượng', async () => {
      const r = await http().post(`/api/projects/${projectId}/documents`).attach('file', Buffer.alloc(6 * 1024 * 1024), 'big.pdf').expect(413);
      expect(r.body.message).toBe('File vượt quá dung lượng cho phép');
      expect(fs.readdirSync(path.join(storageRoot, 'temp'))).toHaveLength(0);
    });
    it('thêm phiên bản mới, không ghi đè phiên bản cũ', async () => {
      await http().post(`/api/projects/${projectId}/documents/${documentId}/versions`).field('note', 'Sửa theo góp ý')
        .attach('file', Buffer.from('%PDF-1.4 v2'), 'Bản vẽ mặt bằng tầng 1 (rev2).pdf').expect(201);
      const r = await http().get(`/api/projects/${projectId}/documents/${documentId}`).expect(200);
      expect(r.body.currentVersionNo).toBe(2);
      expect(r.body.versions).toHaveLength(2);
      for (const v of r.body.versions) expect(fs.existsSync(path.join(storageRoot, v.storagePath))).toBe(true);
    });
    it('từ chối phiên bản trùng nội dung với bản hiện tại', async () => {
      await http().post(`/api/projects/${projectId}/documents/${documentId}/versions`).attach('file', Buffer.from('%PDF-1.4 v2'), 'x.pdf').expect(400);
    });
    it('tải xuống đúng nội dung phiên bản 1 với tên UTF-8', async () => {
      const r = await http().get(`/api/projects/${projectId}/documents/${documentId}/versions/1/download`).buffer(true).parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      }).expect(200);
      expect((r.body as Buffer).toString()).toBe('%PDF-1.4 test bản vẽ');
      expect(r.headers['content-disposition']).toContain(encodeURIComponent('Bản vẽ mặt bằng tầng 1.pdf'));
    });
    it('tải lên Excel mẫu BOQ', async () => {
      if (!fs.existsSync(sampleXlsx)) return;
      const r = await http().post(`/api/projects/${projectId}/documents`).field('category', 'BOQ').attach('file', sampleXlsx).expect(201);
      expect(r.body.latestVersion.extension).toBe('xlsx');
    });
    it('báo lỗi rõ ràng khi document-processor chưa chạy', async () => {
      if (process.env.DOCUMENT_PROCESSOR_URL_TEST) return;
      const docs = await http().get(`/api/projects/${projectId}/documents`).expect(200);
      const xlsx = docs.body.find((d: { latestVersion: { extension: string } }) => d.latestVersion.extension === 'xlsx');
      if (!xlsx) return;
      const r = await http().get(`/api/projects/${projectId}/documents/${xlsx.id}/versions/1/excel-structure`).expect(503);
      expect(r.body.message).toContain('document-processor');
    });
    it('phân tích cấu trúc Excel qua document-processor (khi đang chạy)', async () => {
      if (!process.env.DOCUMENT_PROCESSOR_URL_TEST) return;
      const docs = await http().get(`/api/projects/${projectId}/documents`).expect(200);
      const xlsx = docs.body.find((d: { latestVersion: { extension: string } }) => d.latestVersion.extension === 'xlsx');
      const r = await http().get(`/api/projects/${projectId}/documents/${xlsx.id}/versions/1/excel-structure`).expect(200);
      expect(r.body.sheetCount).toBe(2);
      expect(r.body.source.sha256).toHaveLength(64);
    });
    it('xóa tài liệu cần xác nhận, sau đó ẩn khỏi danh sách nhưng file vẫn còn', async () => {
      await http().delete(`/api/projects/${projectId}/documents/${documentId}`).expect(400);
      await http().delete(`/api/projects/${projectId}/documents/${documentId}`).query({ confirm: 'true' }).expect(200);
      const r = await http().get(`/api/projects/${projectId}/documents`).expect(200);
      expect(r.body.find((d: { id: string }) => d.id === documentId)).toBeUndefined();
      const files = fs.readdirSync(path.join(storageRoot, 'projects', projectId, documentId));
      expect(files).toHaveLength(2);
    });
  });

  describe('Dashboard', () => {
    it('đếm dự án thật, chỉ số tài chính là null kèm lý do (không số giả)', async () => {
      const r = await http().get('/api/dashboard').expect(200);
      expect(r.body.projects.total).toBeGreaterThanOrEqual(6);
      expect(r.body.finance.totalCost).toBeNull();
      expect(r.body.finance.reason).toContain('Chưa có dự án nào lưu phiên bản dự toán');
      expect(r.body.alerts.overBudgetProjects).toBeNull();
      expect(r.body.budget.totalBudgetVnd).toBe('3000000000.5');
    });
    it('lọc theo khách hàng', async () => {
      const r = await http().get('/api/dashboard').query({ customerId }).expect(200);
      expect(r.body.projects.total).toBe(1);
    });
  });

  it('dữ liệu còn nguyên sau khi khởi động lại ứng dụng', async () => {
    await app.close();
    app = await createApp();
    const r = await http().get(`/api/projects/${projectId}`).expect(200);
    expect(r.body.code).toBe(projectCode);
    expect(r.body.customer.id).toBe(customerId);
  });

  it('xóa dự án yêu cầu nhập đúng mã', async () => {
    await http().delete(`/api/projects/${projectId}`).query({ confirmCode: 'SAI' }).expect(400);
    await http().delete(`/api/projects/${projectId}`).query({ confirmCode: projectCode }).expect(200);
    await http().get(`/api/projects/${projectId}`).expect(404);
  });

  it('404 tiếng Việt và từ chối UUID sai', async () => {
    const r = await http().get('/api/khong-ton-tai').expect(404);
    expect(r.body.message).toBe('Không tìm thấy đường dẫn API');
    await http().get('/api/projects/abc').expect(400);
  });
});
