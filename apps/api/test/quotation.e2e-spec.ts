import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import request from 'supertest';
import { authed } from './auth-helper';
import { resetEnvCache } from '../src/config/env';

/**
 * Sprint 5 – xuất file và báo giá khách hàng.
 * Chạy SAU estimate.e2e-spec.ts (test/sequencer.js): dùng dự án “Dự án dự toán (MẪU)” có R1 bị từ chối, R2 đã duyệt
 * (giá vốn 660.000.000 → giá bán 825.000.000 → tổng thanh toán 893.750.000).
 */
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

const binary = (res: request.Response, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

/** Dấu hiệu giá vốn / lợi nhuận không được xuất hiện trong file gửi khách hàng. */
const COST_WORDS = /giá vốn|giá thành|lợi nhuận|margin|chi phí gián tiếp/i;
const COST_NUMBERS = ['660.000.000', '660000000', '500.000.000', '500000000', '165.000.000', '165000000'];

function hasPdfToText() {
  try {
    execFileSync('pdftotext', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function fileText(buf: Buffer, format: string, dir: string): Promise<string> {
  if (format === 'XLSX') {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const out: string[] = [];
    wb.eachSheet((ws) => {
      out.push(ws.name);
      ws.eachRow((row) => row.eachCell((c) => out.push(String(c.value ?? ''))));
      out.push(ws.headerFooter.oddHeader ?? '', ws.headerFooter.oddFooter ?? '');
    });
    return out.join('\n');
  }
  if (format === 'DOCX') {
    const zip = await JSZip.loadAsync(buf);
    const parts = await Promise.all(Object.keys(zip.files).filter((n) => n.startsWith('word/') && n.endsWith('.xml')).map((n) => zip.file(n)!.async('string')));
    return parts.join('\n').replace(/<[^>]+>/g, '');
  }
  const f = path.join(dir, `f-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`);
  fs.writeFileSync(f, buf);
  return execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' });
}

describe('SATI API – Sprint 5: xuất file, báo giá khách hàng (PostgreSQL thật)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let projectId: string;
  let quotationId: string;
  let tmp: string;
  const pdfOk = hasPdfToText();

  beforeAll(async () => {
    const envFile = path.join(repoRoot, '.env');
    if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
    process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
    storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sati-storage-'));
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sati-exp-'));
    process.env.STORAGE_ROOT = storageRoot;
    process.env.DOCUMENT_PROCESSOR_URL = process.env.DOCUMENT_PROCESSOR_URL_TEST ?? 'http://127.0.0.1:59999';
    resetEnvCache();
    app = await createApp();
    prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_TEST } } });
    const p = await prisma.project.findFirstOrThrow({ where: { name: 'Dự án dự toán (MẪU)' } });
    projectId = p.id;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await app?.close();
    fs.rmSync(storageRoot, { recursive: true, force: true });
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const http = () => authed(app.getHttpServer());
  /** PUT báo giá gửi cả biểu mẫu (giống giao diện). */
  type Q = Record<string, unknown> & { version: number };
  const form = (q: Q, patch: Record<string, unknown>) => ({
    expectedVersion: q.version, title: q.title, recipientName: q.recipientName, recipientAddress: q.recipientAddress, attentionTo: q.attentionTo,
    quoteDate: q.quoteDate, validityDays: q.validityDays, paymentTerms: q.paymentTerms, deliveryTerms: q.deliveryTerms, warrantyTerms: q.warrantyTerms,
    otherTerms: q.otherTerms, note: q.note, ...patch,
  });
  const download = async (downloadPath: string) => {
    const res = await http().get(`/api${downloadPath}`).buffer(true).parse(binary).expect(200);
    return { res, buf: res.body as Buffer };
  };

  describe('Thông tin doanh nghiệp và logo (cấu hình, không có sẵn)', () => {
    it('ban đầu chỉ có tên công ty (seed đã xác nhận) – các thông tin khác để trống, không tự điền', async () => {
      const c = (await http().get('/api/settings/company').expect(200)).body;
      expect(c.company).toMatchObject({ name: 'Công ty Cổ phần SatiGroup', address: null, taxCode: null, phone: null });
      expect(c.logo).toBeNull();
    });
    it('kiểm tra dữ liệu và lưu thông tin công ty', async () => {
      await http().put('/api/settings/company').send({ name: '' }).expect(400);
      await http().put('/api/settings/company').send({ name: 'X', taxCode: 'abc' }).expect(400);
      const c = (await http().put('/api/settings/company').send({
        name: 'CÔNG TY CỔ PHẦN SATIGROUP (KIỂM THỬ)', shortName: 'SatiGroup', address: 'Địa chỉ kiểm thử', taxCode: '0101234567',
        phone: '024 0000 0000', email: 'test@example.com', website: '', representative: 'Người đại diện kiểm thử', representativeTitle: 'Giám đốc',
      }).expect(200)).body;
      expect(c.company).toMatchObject({ name: 'CÔNG TY CỔ PHẦN SATIGROUP (KIỂM THỬ)', website: null, taxCode: '0101234567' });
      expect(await prisma.auditLog.count({ where: { entityType: 'system_setting', entityId: 'company' } })).toBeGreaterThan(0);
    });
    it('logo: chỉ nhận PNG/JPEG (kiểm tra nội dung file), tối đa 2MB', async () => {
      await http().post('/api/settings/company/logo').attach('file', Buffer.from('không phải ảnh'), 'logo.png').expect(400);
      await http().post('/api/settings/company/logo').attach('file', Buffer.alloc(2 * 1024 * 1024 + 10, 0x89), 'big.png').expect((r) => expect([400, 413]).toContain(r.status));
      // PNG 1×1 hợp lệ
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
      const r = (await http().post('/api/settings/company/logo').attach('file', png, 'logo.png').expect(201)).body;
      expect(r.logo).toMatchObject({ mime: 'image/png', size: png.length });
      const got = await http().get('/api/settings/company/logo').buffer(true).parse(binary).expect(200);
      expect(Buffer.compare(got.body as Buffer, png)).toBe(0);
    });
  });

  describe('Xuất BOQ và dự toán nội bộ', () => {
    it('BOQ: 3 định dạng, đánh dấu tài liệu nội bộ, tổng khớp hệ thống', async () => {
      const boq = (await http().get(`/api/projects/${projectId}/boq`).expect(200)).body;
      for (const format of ['XLSX', 'DOCX', 'PDF']) {
        if (format === 'PDF' && !pdfOk) continue;
        const log = (await http().post(`/api/projects/${projectId}/boq/export`).send({ format }).expect(201)).body;
        expect(log).toMatchObject({ docType: 'BOQ', format, isConfidential: true, projectId });
        expect(Number(log.sizeBytes)).toBeGreaterThan(1000);
        const { res, buf } = await download(log.downloadPath);
        expect(res.headers['x-content-sha256']).toBe(createHash('sha256').update(buf).digest('hex'));
        expect(res.headers['content-disposition']).toContain('BOQ_');
        const text = await fileText(buf, format, tmp);
        expect(text).toContain('NỘI BỘ');
        const total = boq.totals?.totalCost ?? boq.totalCost;
        if (total) expect(text.replace(/\s/g, '')).toMatch(new RegExp(`${Number(total).toLocaleString('de-DE').replace(/\./g, '\\.')}|${total}`));
      }
      await http().post(`/api/projects/${projectId}/boq/export`).send({ format: 'CSV' }).expect(400);
    });
    it('dự toán nội bộ: cần phiên bản đã lưu; có giá vốn, lợi nhuận; tổng khớp phiên bản', async () => {
      await http().post(`/api/projects/${projectId}/estimate/export`).send({ format: 'XLSX', revisionNo: 99 }).expect(404);
      const log = (await http().post(`/api/projects/${projectId}/estimate/export`).send({ format: 'XLSX', revisionNo: 2 }).expect(201)).body;
      expect(log).toMatchObject({ docType: 'INTERNAL_ESTIMATE', refRevisionNo: 2, isConfidential: true });
      const { buf } = await download(log.downloadPath);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as unknown as ArrayBuffer);
      expect(wb.worksheets.length).toBeGreaterThanOrEqual(3);
      const text = await fileText(buf, 'XLSX', tmp);
      expect(text).toContain('BẢO MẬT');
      expect(text).toMatch(/660000000|660\.000\.000/);
      expect(text).toMatch(/893750000|893\.750\.000/);
      for (const format of ['DOCX', 'PDF']) {
        if (format === 'PDF' && !pdfOk) continue;
        const l = (await http().post(`/api/projects/${projectId}/estimate/export`).send({ format }).expect(201)).body;
        const t = await fileText((await download(l.downloadPath)).buf, format, tmp);
        expect(t).toContain('893.750.000');
        expect(t).toContain('660.000.000');
      }
    });
  });

  describe('Báo giá khách hàng', () => {
    it('chỉ lập từ phiên bản dự toán đã duyệt', async () => {
      await http().post('/api/quotations').send({ projectId, estimateRevisionNo: 1 }).expect(400); // R1 bị từ chối
      await http().post('/api/quotations').send({ projectId, estimateRevisionNo: 9 }).expect(404);
      await http().post('/api/quotations').send({ projectId: '00000000-0000-4000-8000-000000000000', estimateRevisionNo: 2 }).expect(404);
    });
    it('lập báo giá từ R2: giá, thuế, tổng sao chép nguyên; không có giá vốn', async () => {
      const q = (await http().post('/api/quotations').send({ projectId, estimateRevisionNo: 2 }).expect(201)).body;
      quotationId = q.id;
      expect(q.code).toMatch(/^BG-\d{4}-0001$/);
      expect(q).toMatchObject({ status: 'DRAFT', estimateRevisionNo: 2, subtotal: '825000000', vatTotal: '68750000', totalPayment: '893750000', currentRevisionNo: 0 });
      expect(q.paymentTerms).toBeNull(); // không tự điền điều khoản
      expect(q.items).toHaveLength(2);
      expect(q.items.map((i: { amount: string }) => Number(i.amount)).reduce((a: number, b: number) => a + b, 0)).toBe(825000000);
      expect(JSON.stringify(q.items)).not.toMatch(/cost|profit|margin/i);
      const list = (await http().get(`/api/quotations?projectId=${projectId}`).expect(200)).body;
      expect(list).toHaveLength(1);
    });
    it('sửa điều khoản (chống ghi đè), xuất bản nháp có dấu BẢN NHÁP', async () => {
      const q = (await http().get(`/api/quotations/${quotationId}`).expect(200)).body;
      await http().put(`/api/quotations/${quotationId}`).send(form(q, { quoteDate: '2026-13-01' })).expect(400);
      const u = (await http().put(`/api/quotations/${quotationId}`).send(form(q, { paymentTerms: 'Thanh toán 2 đợt (kiểm thử)', validityDays: 30, deliveryTerms: 'Giao hàng trong 30 ngày' })).expect(200)).body;
      expect(u).toMatchObject({ paymentTerms: 'Thanh toán 2 đợt (kiểm thử)', validityDays: 30, version: q.version + 1 });
      await http().put(`/api/quotations/${quotationId}`).send(form(q, { note: 'cũ' })).expect(409);
      const log = (await http().post(`/api/quotations/${quotationId}/export`).send({ format: 'DOCX' }).expect(201)).body;
      expect(log).toMatchObject({ docType: 'QUOTATION', isDraft: true, isConfidential: false, refRevisionNo: null });
      const t = await fileText((await download(log.downloadPath)).buf, 'DOCX', tmp);
      expect(t).toContain('BẢN NHÁP');
    });
    it('đồng bộ lại từ phiên bản chưa duyệt bị từ chối', async () => {
      const q = (await http().get(`/api/quotations/${quotationId}`).expect(200)).body;
      await http().post(`/api/quotations/${quotationId}/sync`).send({ expectedVersion: q.version, estimateRevisionNo: 1 }).expect(400);
      const s = (await http().post(`/api/quotations/${quotationId}/sync`).send({ expectedVersion: q.version, estimateRevisionNo: 2 }).expect(201)).body;
      expect(s.totalPayment).toBe('893750000');
    });
    it('phát hành: cần tên khách hàng; tạo bản L1 bất biến', async () => {
      let q = (await http().get(`/api/quotations/${quotationId}`).expect(200)).body;
      if (q.recipientName) {
        q = (await http().put(`/api/quotations/${quotationId}`).send(form(q, { recipientName: null })).expect(200)).body;
      }
      const bad = await http().post(`/api/quotations/${quotationId}/issue`).send({ expectedVersion: q.version }).expect(400);
      expect(bad.body.message).toContain('Kính gửi');
      q = (await http().put(`/api/quotations/${quotationId}`).send(form(q, { recipientName: 'Khách hàng kiểm thử', attentionTo: 'Ban quản lý dự án' })).expect(200)).body;
      const issued = (await http().post(`/api/quotations/${quotationId}/issue`).send({ expectedVersion: q.version, note: 'Gửi lần 1' }).expect(201)).body;
      expect(issued).toMatchObject({ status: 'ISSUED', currentRevisionNo: 1 });
      expect(issued.revisions).toHaveLength(1);
      await http().put(`/api/quotations/${quotationId}`).send(form(issued, { note: 'x' })).expect(400);
      const r1 = (await http().get(`/api/quotations/${quotationId}/revisions/1`).expect(200)).body;
      expect(r1.totalPayment).toBe('893750000');
      expect(r1.snapshot.company.name).toContain('SATIGROUP');
      const rev = await prisma.quotationRevision.findFirstOrThrow({ where: { quotationId, revisionNo: 1 } });
      await expect(prisma.quotationRevision.update({ where: { id: rev.id }, data: { note: 'sửa' } })).rejects.toThrow();
      await expect(prisma.quotationRevision.delete({ where: { id: rev.id } })).rejects.toThrow();
    });
    it('file báo giá phát hành (3 định dạng): đủ tổng tiền, bằng chữ, điều khoản; KHÔNG có giá vốn/lợi nhuận', async () => {
      for (const format of ['XLSX', 'DOCX', 'PDF']) {
        if (format === 'PDF' && !pdfOk) continue;
        const log = (await http().post(`/api/quotations/${quotationId}/export`).send({ format, revisionNo: 1 }).expect(201)).body;
        expect(log).toMatchObject({ isDraft: false, isConfidential: false, refRevisionNo: 1 });
        expect(log.fileName).toContain('_L1');
        const { buf } = await download(log.downloadPath);
        expect(buf.length).toBeGreaterThan(1000);
        const text = await fileText(buf, format, tmp);
        expect(text).toMatch(/893750000|893\.750\.000/);
        expect(text).toContain('Khách hàng kiểm thử');
        expect(text).toContain('Thanh toán 2 đợt (kiểm thử)');
        expect(text).not.toContain('BẢN NHÁP');
        expect(text).not.toMatch(COST_WORDS);
        for (const n of COST_NUMBERS) expect(text).not.toContain(n);
        if (format !== 'XLSX') expect(text).toContain('Bằng chữ');
      }
      await http().post(`/api/quotations/${quotationId}/export`).send({ format: 'PDF', revisionNo: 5 }).expect(404);
    });
    it('sửa đổi → L2 (L1 giữ nguyên); hủy cần lý do', async () => {
      let q = (await http().post(`/api/quotations/${quotationId}/revise`).expect(201)).body;
      expect(q.status).toBe('DRAFT');
      q = (await http().put(`/api/quotations/${quotationId}`).send(form(q, { paymentTerms: 'Thanh toán 1 đợt' })).expect(200)).body;
      q = (await http().post(`/api/quotations/${quotationId}/issue`).send({ expectedVersion: q.version }).expect(201)).body;
      expect(q).toMatchObject({ status: 'ISSUED', currentRevisionNo: 2 });
      const r1 = (await http().get(`/api/quotations/${quotationId}/revisions/1`).expect(200)).body;
      expect(r1.snapshot.quotation.terms?.paymentTerms ?? JSON.stringify(r1.snapshot)).toContain('2 đợt');
      await http().post(`/api/quotations/${quotationId}/cancel`).send({ reason: 'x' }).expect(400);
      q = (await http().post(`/api/quotations/${quotationId}/cancel`).send({ reason: 'Khách hàng dừng dự án' }).expect(201)).body;
      expect(q.status).toBe('CANCELLED');
      await http().post(`/api/quotations/${quotationId}/revise`).expect(400);
    });
  });

  describe('Nhật ký xuất file (export_logs)', () => {
    it('liệt kê theo dự án/loại; không sửa, không xóa được', async () => {
      const all = (await http().get(`/api/exports?projectId=${projectId}`).expect(200)).body as { docType: string }[];
      expect(all.length).toBeGreaterThanOrEqual(10);
      const qs = (await http().get(`/api/exports?projectId=${projectId}&docType=QUOTATION`).expect(200)).body as { docType: string }[];
      expect(qs.every((l) => l.docType === 'QUOTATION')).toBe(true);
      const one = await prisma.exportLog.findFirstOrThrow({ where: { projectId } });
      await expect(prisma.exportLog.update({ where: { id: one.id }, data: { fileName: 'x' } })).rejects.toThrow();
      await expect(prisma.exportLog.delete({ where: { id: one.id } })).rejects.toThrow();
      await http().get('/api/exports/00000000-0000-4000-8000-000000000000/download').expect(404);
    });
  });
});
