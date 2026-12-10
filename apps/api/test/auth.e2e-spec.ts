import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import request from 'supertest';
import { authed, TEST_ADMIN_PASSWORD } from './auth-helper';
import { resetEnvCache } from '../src/config/env';
import { hashPassword } from '../src/auth/password';

/** Sprint 9 – đăng nhập, phiên, khóa tài khoản, phân quyền theo vai trò, quản lý người dùng, tạo quản trị viên lần đầu. */
const repoRoot = path.resolve(__dirname, '..', '..', '..');

describe('Sprint 9 – Đăng nhập & phân quyền', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let adminEmail: string;
  const admin = () => authed(app.getHttpServer());
  const raw = () => request(app.getHttpServer());
  const as = (cookie: string) => authed(app.getHttpServer(), cookie);

  async function login(email: string, password: string, expectStatus = 200) {
    const r = await raw().post('/api/auth/login').send({ email, password }).expect(expectStatus);
    const set = r.headers['set-cookie'] as unknown as string[] | undefined;
    return { res: r, cookie: set?.[0]?.split(';')[0] ?? '', setCookie: set?.[0] ?? '' };
  }

  beforeAll(async () => {
    const envFile = path.join(repoRoot, '.env');
    if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
    process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
    process.env.STORAGE_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'sati-storage-'));
    process.env.LOGIN_MAX_ATTEMPTS = '5';
    resetEnvCache();
    const { AppModule } = await import('../src/app.module');
    const { configureApp } = await import('../src/bootstrap');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_TEST } } });
    adminEmail = process.env.SATI_TEST_ADMIN_EMAIL ?? 'admin@satigroup.local';
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await app?.close();
  });

  it('chưa đăng nhập: API nghiệp vụ trả 401; health và trạng thái đăng nhập công khai', async () => {
    const r = await raw().get('/api/projects').expect(401);
    expect(r.body.code).toBe('UNAUTHENTICATED');
    await raw().post('/api/projects').send({ name: 'x' }).expect(401);
    await raw().get('/api/health').expect(200);
    expect((await raw().get('/api/auth/status').expect(200)).body).toEqual({ setupRequired: false });
    await raw().get('/api/projects').set('Cookie', 'sati_session=gia-mao').expect(401);
  });

  it('đăng nhập: sai mật khẩu và email không tồn tại cùng một thông báo; cookie HttpOnly SameSite=Lax; đăng xuất thu hồi phiên', async () => {
    const wrong = await login(adminEmail, 'SaiMatKhau999', 401);
    const unknown = await login('khongco@satigroup.local', 'SaiMatKhau999', 401);
    expect(wrong.res.body.message).toBe(unknown.res.body.message);
    const ok = await login(adminEmail.toUpperCase(), TEST_ADMIN_PASSWORD);
    expect(ok.setCookie).toMatch(/^sati_session=[A-Za-z0-9_-]{40,};/);
    expect(ok.setCookie).toMatch(/HttpOnly/);
    expect(ok.setCookie).toMatch(/SameSite=Lax/);
    const me = (await as(ok.cookie).get('/api/auth/me').expect(200)).body;
    expect(me).toMatchObject({ email: adminEmail, mustChangePassword: false });
    expect(me.roles.map((r: { code: string }) => r.code)).toContain('ADMIN');
    expect(me.permissions).toContain('user.manage');
    const token = ok.cookie.split('=')[1];
    expect(await prisma.userSession.count({ where: { tokenHash: createHash('sha256').update(token).digest('hex') } })).toBe(1); // chỉ lưu hash
    expect(await prisma.userSession.count({ where: { tokenHash: token } })).toBe(0);
    await as(ok.cookie).post('/api/auth/logout').expect(200);
    await as(ok.cookie).get('/api/auth/me').expect(401);
  });

  it('khóa tài khoản sau 5 lần sai; quản trị viên đặt lại mật khẩu tạm → mở khóa, buộc đổi mật khẩu', async () => {
    const u = (await admin().post('/api/users').send({ email: 'ktv.khoa@satigroup.local', fullName: 'Kỹ thuật viên Khóa', roleCodes: ['TECHNICAL_ENGINEER'], password: 'TamThoi12345' }).expect(201)).body;
    expect(u).toMatchObject({ hasPassword: true, mustChangePassword: true, roles: [{ code: 'TECHNICAL_ENGINEER', name: 'Kỹ sư kỹ thuật' }] });
    expect(u.passwordHash).toBeUndefined();
    for (let i = 0; i < 5; i++) await login('ktv.khoa@satigroup.local', `Sai${i}abcdefgh`, 401);
    const locked = await login('ktv.khoa@satigroup.local', 'TamThoi12345', 429);
    expect(locked.res.body.message).toMatch(/tạm khóa/);
    await admin().post(`/api/users/${u.id}/reset-password`).send({ password: 'DatLai123456' }).expect(201);
    const ok = await login('ktv.khoa@satigroup.local', 'DatLai123456');
    const blocked = await as(ok.cookie).get('/api/projects').expect(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    await as(ok.cookie).post('/api/auth/password').send({ currentPassword: 'DatLai123456', newPassword: 'ngan' }).expect(400);
    await as(ok.cookie).post('/api/auth/password').send({ currentPassword: 'Sai12345678', newPassword: 'MatKhauMoi2026' }).expect(400);
    await as(ok.cookie).post('/api/auth/password').send({ currentPassword: 'DatLai123456', newPassword: 'MatKhauMoi2026' }).expect(200);
    await as(ok.cookie).get('/api/projects').expect(200);
    const db = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(db.passwordHash).toMatch(/^scrypt\$/);
    expect(db.passwordHash).not.toContain('MatKhauMoi2026');
  });

  it('phân quyền theo vai trò: Dự toán viên, Chỉ xem, Kỹ sư kỹ thuật', async () => {
    const mk = async (email: string, role: string) => {
      await admin().post('/api/users').send({ email, fullName: `Người dùng ${role}`, roleCodes: [role], password: 'TamThoi12345' }).expect(201);
      const s = await login(email, 'TamThoi12345');
      await as(s.cookie).post('/api/auth/password').send({ currentPassword: 'TamThoi12345', newPassword: 'ChinhThuc2026' }).expect(200);
      return s.cookie;
    };
    const est = await mk('dutoan@satigroup.local', 'ESTIMATOR');
    const viewer = await mk('chixem@satigroup.local', 'VIEWER');
    const eng = await mk('kysu@satigroup.local', 'TECHNICAL_ENGINEER');

    const projectId = (await as(est).post('/api/projects').send({ name: 'Dự án phân quyền (MẪU S9)' }).expect(201)).body.id;
    await as(est).post(`/api/projects/${projectId}/boq`).send({}).expect(201);
    // người tạo được ghi là người đăng nhập
    const audit = await prisma.auditLog.findFirst({ where: { entityType: 'project', entityId: projectId, action: 'CREATE' } });
    const estUser = await prisma.user.findUniqueOrThrow({ where: { email: 'dutoan@satigroup.local' } });
    expect(audit?.userId).toBe(estUser.id);

    // Dự toán viên: không duyệt BOQ, không xóa dự án, không quản lý người dùng, không cấu hình AI, không duyệt dự toán
    const deny = async (p: Promise<request.Response>, perm: string) => {
      const r = await p;
      expect(r.status).toBe(403);
      expect(r.body.missing).toContain(perm);
    };
    await deny(as(est).post(`/api/projects/${projectId}/boq/approve`).send({ itemIds: [] }), 'boq.approve');
    await deny(as(est).delete(`/api/projects/${projectId}?confirm=true`), 'project.delete');
    await deny(as(est).get('/api/users'), 'user.manage');
    await deny(as(est).put('/api/ai/providers/GROQ').send({ enabled: true }), 'ai.configure');
    await deny(as(est).post(`/api/projects/${projectId}/estimate/approvals`).send({}), 'estimate.approve');
    await as(est).get(`/api/projects/${projectId}/boq`).expect(200);

    // Chỉ xem: xem dự án, không xem BOQ/giá vốn, không sửa
    await as(viewer).get(`/api/projects/${projectId}`).expect(200);
    await deny(as(viewer).get(`/api/projects/${projectId}/boq`), 'boq.read');
    await deny(as(viewer).get('/api/estimates'), 'cost.read');
    // Tổng quan: người không có cost.read không nhận số liệu giá trị dự toán / giá vốn / lợi nhuận
    const dv = (await as(viewer).get('/api/dashboard').expect(200)).body;
    expect(dv.finance).toMatchObject({ restricted: true, totalEstimateValue: null, totalCost: null, totalExpectedProfit: null, averageMargin: null });
    expect(dv.alerts.overBudgetList).toEqual([]);
    expect((await admin().get('/api/dashboard').expect(200)).body.finance.restricted).toBe(false);
    await deny(as(viewer).put(`/api/projects/${projectId}`).send({ name: 'Đổi tên' }), 'project.write');
    await deny(as(viewer).get('/api/materials'), 'material.read');

    // Kỹ sư: soạn phương án nhưng không duyệt; không xem dự toán nội bộ
    await deny(as(eng).post(`/api/projects/${projectId}/design-options/00000000-0000-4000-8000-000000000000/decision`).send({}), 'design.approve');
    await deny(as(eng).get(`/api/projects/${projectId}/estimate`), 'cost.read');
    await as(eng).get(`/api/projects/${projectId}/design-options`).expect(200);
  });

  it('chặn request ghi từ trang web lạ (Origin không được phép)', async () => {
    const r = await admin().post('/api/projects').set('Origin', 'http://trang-la.example').send({ name: 'CSRF' }).expect(403);
    expect(r.body.message).toMatch(/không được phép/);
    await admin().post('/api/projects').set('Origin', 'http://localhost:3000').send({ name: 'Từ web hợp lệ (MẪU S9)' }).expect(201);
  });

  it('quản lý người dùng: ngừng tài khoản thu hồi phiên; không tự ngừng/tự bỏ quyền quản trị; email trùng', async () => {
    const s = await login('chixem@satigroup.local', 'ChinhThuc2026');
    const viewerId = (await prisma.user.findUniqueOrThrow({ where: { email: 'chixem@satigroup.local' } })).id;
    await admin().put(`/api/users/${viewerId}`).send({ isActive: false }).expect(200);
    await as(s.cookie).get('/api/projects').expect(401);
    await login('chixem@satigroup.local', 'ChinhThuc2026', 401);
    const adminId = (await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } })).id;
    await admin().put(`/api/users/${adminId}`).send({ isActive: false }).expect(403);
    await admin().put(`/api/users/${adminId}`).send({ roleCodes: ['VIEWER'] }).expect(403);
    await admin().post('/api/users').send({ email: 'dutoan@satigroup.local', fullName: 'Trùng', roleCodes: ['VIEWER'], password: 'TamThoi12345' }).expect(409);
    await admin().post('/api/users').send({ email: 'moi@satigroup.local', fullName: 'Mới', roleCodes: ['KHONG_CO'], password: 'TamThoi12345' }).expect(400);
    await admin().post('/api/users').send({ email: 'moi@satigroup.local', fullName: 'Mới', roleCodes: ['VIEWER'], password: 'chi-co-chu' }).expect(400);
    const roles = (await admin().get('/api/roles').expect(200)).body as { code: string; permissions: string[] }[];
    expect(roles.find((r) => r.code === 'VIEWER')!.permissions).toEqual(['customer.read', 'design.read', 'document.read', 'project.read']);
    const list = (await admin().get('/api/users').expect(200)).body as { email: string; passwordHash?: string }[];
    expect(list.every((u) => u.passwordHash === undefined)).toBe(true);
  });

  it('tạo quản trị viên lần đầu: chỉ khi chưa ai có mật khẩu, không làm lại được', async () => {
    const saved = await prisma.user.findMany({ select: { id: true, passwordHash: true } });
    try {
      await prisma.user.updateMany({ data: { passwordHash: null } });
      expect((await raw().get('/api/auth/status').expect(200)).body).toEqual({ setupRequired: true });
      await raw().post('/api/auth/setup').send({ fullName: 'Quản trị', email: 'qt@satigroup.local', password: 'ngan' }).expect(400);
      const r = await raw().post('/api/auth/setup').send({ fullName: 'Quản trị SatiGroup', email: 'qt@satigroup.local', password: 'QuanTri20261' }).expect(201);
      const cookie = (r.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
      const me = (await as(cookie).get('/api/auth/me').expect(200)).body;
      expect(me.roles.map((x: { code: string }) => x.code)).toEqual(['ADMIN']);
      await raw().post('/api/auth/setup').send({ fullName: 'Kẻ khác', email: 'khac@satigroup.local', password: 'KeKhac123456' }).expect(409);
      expect((await raw().get('/api/auth/status').expect(200)).body).toEqual({ setupRequired: false });
    } finally {
      for (const u of saved) await prisma.user.update({ where: { id: u.id }, data: { passwordHash: u.passwordHash } });
      const qt = await prisma.user.findUnique({ where: { email: 'qt@satigroup.local' } });
      if (qt) await prisma.user.update({ where: { id: qt.id }, data: { passwordHash: null, isActive: false } });
      // mật khẩu quản trị viên kiểm thử không đổi
      const a = await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } });
      if (!a.passwordHash) await prisma.user.update({ where: { id: a.id }, data: { passwordHash: await hashPassword(TEST_ADMIN_PASSWORD) } });
    }
  });
});
