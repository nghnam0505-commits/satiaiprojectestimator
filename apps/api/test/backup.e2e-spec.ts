import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { authed } from './auth-helper';
import { resetEnvCache } from '../src/config/env';
import { restoreBackup, verifyBackup, type BackupConfig } from '../src/backup/backup-core';

/** Sprint 9 – sao lưu (database + file), kiểm tra toàn vẹn, phục hồi vào database riêng và đối chiếu. */
const repoRoot = path.resolve(__dirname, '..', '..', '..');

describe('Sprint 9 – Sao lưu / phục hồi', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let storageRoot: string;
  let backupRoot: string;
  let name: string;
  const http = () => authed(app.getHttpServer());

  beforeAll(async () => {
    const envFile = path.join(repoRoot, '.env');
    if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
    process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
    storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sati-storage-'));
    backupRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sati-backups-'));
    process.env.STORAGE_ROOT = storageRoot;
    process.env.BACKUP_ROOT = backupRoot;
    process.env.PG_DUMP_PATH = 'pg_dump';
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

  it('tạo bản sao lưu: database + file dự án + manifest (SHA-256, số bản ghi, migration)', async () => {
    const p = (await http().post('/api/projects').send({ name: 'Dự án sao lưu (MẪU S9)' }).expect(201)).body;
    await http().post(`/api/projects/${p.id}/documents`).field('isConfidential', 'false').field('category', 'OTHER').attach('file', Buffer.from('noi dung ho so sao luu'), { filename: 'ghi-chu.pdf', contentType: 'application/pdf' }).expect(201);
    const m = (await http().post('/api/backups').send({ note: 'Kiểm thử' }).expect(201)).body;
    name = m.name;
    expect(name).toMatch(/^sati-backup-\d{8}-\d{6}-[a-z0-9]{4}$/);
    expect(m).toMatchObject({ format: 1, trigger: 'MANUAL', note: 'Kiểm thử', createdBy: expect.any(String), storageFileCount: 1 });
    expect(m.files.map((f: { name: string }) => f.name)).toEqual(['database.dump', 'storage.tar.gz']);
    expect(m.files[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(m.counts.projects).toBe(await prisma.project.count());
    expect(m.migrations).toContain('20261208102536_sprint8_cad_analyses');
    expect(fs.existsSync(path.join(backupRoot, name, 'manifest.json'))).toBe(true);
    const st = (await http().get('/api/backups').expect(200)).body;
    expect(st.backups[0]).toMatchObject({ name, totalBytes: expect.any(Number) });
    expect(st.backupRoot).toBe(backupRoot);
    const audit = await prisma.auditLog.findFirst({ where: { entityType: 'backup', entityId: name, action: 'CREATE' } });
    expect(audit).toBeTruthy();
  });

  it('kiểm tra toàn vẹn: đạt; file bị sửa → phát hiện', async () => {
    const ok = (await http().post(`/api/backups/${name}/verify`).expect(201)).body;
    expect(ok.ok).toBe(true);
    expect(ok.checks.map((c: { check: string }) => c.check)).toEqual(['SHA-256 database.dump', 'SHA-256 storage.tar.gz', 'Đọc file database', 'Đọc file lưu trữ']);
    const dl = await http().get(`/api/backups/${name}/files/database.dump`).expect(200);
    expect(dl.headers['x-content-sha256']).toMatch(/^[0-9a-f]{64}$/);
    // bản sao để sửa thử (không đụng bản thật)
    const copy = name.replace(/-[a-z0-9]{4}$/, '-hong');
    fs.cpSync(path.join(backupRoot, name), path.join(backupRoot, copy), { recursive: true });
    fs.appendFileSync(path.join(backupRoot, copy, 'storage.tar.gz'), 'x');
    const cfg: BackupConfig = { databaseUrl: process.env.DATABASE_URL_TEST!, storageRoot, backupRoot, pgDump: 'pg_dump', pgRestore: 'pg_restore' };
    const bad = await verifyBackup(cfg, copy);
    expect(bad.ok).toBe(false);
    expect(bad.checks[1]).toMatchObject({ ok: false });
    await expect(restoreBackup(cfg, copy)).rejects.toThrow(/không toàn vẹn/);
    fs.rmSync(path.join(backupRoot, copy), { recursive: true, force: true });
  });

  it('phục hồi vào database riêng: số bản ghi khớp, file dự án trở lại, trigger chỉ-ghi-thêm còn nguyên', async () => {
    const dbName = `sati_restore_check_${Date.now()}`;
    const target = new URL(process.env.DATABASE_URL_TEST!);
    target.pathname = `/${dbName}`;
    await prisma.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
    const restoredStorage = fs.mkdtempSync(path.join(os.tmpdir(), 'sati-restored-'));
    const cfg: BackupConfig = { databaseUrl: process.env.DATABASE_URL_TEST!, storageRoot, backupRoot, pgDump: 'pg_dump', pgRestore: 'pg_restore' };
    try {
      const r = await restoreBackup(cfg, name, { targetDatabaseUrl: target.toString(), targetStorageRoot: restoredStorage });
      expect(r.countsMatch).toBe(true);
      expect(r.diff).toEqual([]);
      const files: string[] = fs.readdirSync(restoredStorage, { recursive: true }).map(String);
      expect(files.some((f) => f.endsWith('.pdf'))).toBe(true);
      const restored = new PrismaClient({ datasources: { db: { url: target.toString() } } });
      try {
        expect(await restored.project.count({ where: { name: 'Dự án sao lưu (MẪU S9)' } })).toBe(1);
        const q = 'SELECT trigger_name, event_object_table FROM information_schema.triggers ORDER BY 1, 2';
        const want = await prisma.$queryRawUnsafe<unknown[]>(q);
        expect(want.length).toBeGreaterThanOrEqual(13);
        expect(await restored.$queryRawUnsafe(q)).toEqual(want);
      } finally {
        await restored.$disconnect();
      }
    } finally {
      await prisma.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    }
  });

  it('xóa bản sao lưu cần xác nhận; tên lạ bị từ chối; thiếu pg_dump báo rõ', async () => {
    await http().delete(`/api/backups/${name}`).expect(400);
    await http().post('/api/backups/..%2F..%2Fetc/verify').expect(404);
    await http().get(`/api/backups/${name}/files/manifest.json`).expect(404);
    process.env.PG_DUMP_PATH = '/khong/co/pg_dump';
    resetEnvCache();
    const r = await http().post('/api/backups').send({}).expect(503);
    expect(r.body.message).toMatch(/pg_dump/);
    process.env.PG_DUMP_PATH = 'pg_dump';
    resetEnvCache();
    await http().delete(`/api/backups/${name}?confirm=true`).expect(200);
    expect(fs.existsSync(path.join(backupRoot, name))).toBe(false);
    expect(fs.readdirSync(backupRoot).filter((n) => n.startsWith('.'))).toEqual([]); // không để lại thư mục dở dang
  });
});
