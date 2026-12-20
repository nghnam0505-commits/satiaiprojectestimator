/**
 * Sao lưu / phục hồi (Sprint 9) – dùng chung cho API và công cụ dòng lệnh (cli.ts).
 * Một bản sao lưu là một thư mục:
 *   database.dump   – pg_dump định dạng custom (toàn bộ database)
 *   storage.tar.gz  – toàn bộ file dự án (hồ sơ, bản vẽ, file xuất, logo…), trừ thư mục tạm
 *   manifest.json   – thời điểm, phiên bản, migration, số bản ghi, SHA-256 từng file
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { PrismaClient } from '@prisma/client';

const run = promisify(execFile);
export const MANIFEST = 'manifest.json';
export const DB_FILE = 'database.dump';
export const STORAGE_FILE = 'storage.tar.gz';
const NAME_RE = /^sati-backup-\d{8}-\d{6}-[a-z0-9]{4}$/;
const EXCLUDE_DIRS = ['temp', 'backups'];
/** Thư mục giữ file cũ khi phục hồi vào thư mục là điểm gắn (Docker volume) – không đưa vào bản sao lưu. */
const PRE_RESTORE_PREFIX = '.truoc-phuc-hoi-';
const excludedTopDirs = (storageAbs: string) =>
  existsSync(storageAbs) ? [...EXCLUDE_DIRS, ...readdirSync(storageAbs).filter((d) => d.startsWith(PRE_RESTORE_PREFIX))] : EXCLUDE_DIRS;
const TIMEOUT = 30 * 60 * 1000;

export interface BackupConfig {
  databaseUrl: string;
  storageRoot: string;
  backupRoot: string;
  pgDump: string;
  pgRestore: string;
}

export interface BackupManifest {
  format: 1;
  name: string;
  createdAt: string;
  trigger: 'MANUAL' | 'AUTO' | 'CLI' | 'PRE_RESTORE';
  createdBy: string | null;
  appVersion: string;
  pgDumpVersion: string;
  migrations: string[];
  counts: Record<string, number>;
  files: { name: string; bytes: number; sha256: string }[];
  storageFileCount: number;
  note: string | null;
}

/** Bảng đếm để đối chiếu sau phục hồi */
export const COUNT_TABLES = ['users', 'customers', 'projects', 'project_documents', 'document_versions', 'materials', 'supplier_quotes', 'boq_items', 'estimates', 'estimate_revisions', 'quotation_headers', 'quotation_revisions', 'design_options', 'cad_analyses', 'audit_logs'] as const;

export function isBackupName(name: string) {
  return NAME_RE.test(name);
}

/** pg_dump/pg_restore không hiểu tham số `?schema=` của Prisma – bỏ phần query, giữ mật khẩu ngoài dòng lệnh (PGPASSWORD). */
export function pgConnection(databaseUrl: string): { url: string; env: NodeJS.ProcessEnv } {
  const u = new URL(databaseUrl);
  const password = decodeURIComponent(u.password);
  u.password = '';
  const sslmode = u.searchParams.get('sslmode');
  u.search = '';
  if (sslmode) u.searchParams.set('sslmode', sslmode);
  return { url: u.toString(), env: { ...process.env, PGPASSWORD: password } };
}

export function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (c) => h.update(c)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function countFiles(dir: string): number {
  if (!existsSync(dir)) return 0;
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) n += countFiles(path.join(dir, e.name));
    else if (e.name !== '.gitkeep') n++;
  }
  return n;
}

export async function dbCounts(prisma: PrismaClient): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of COUNT_TABLES) {
    const r = await prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*)::bigint AS n FROM "${t}"`);
    out[t] = Number(r[0].n);
  }
  return out;
}

async function migrations(prisma: PrismaClient): Promise<string[]> {
  const r = await prisma.$queryRawUnsafe<{ migration_name: string }[]>('SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name');
  return r.map((x) => x.migration_name);
}

export async function createBackup(cfg: BackupConfig, opts: { trigger: BackupManifest['trigger']; createdBy: string | null; appVersion: string; note?: string | null }): Promise<BackupManifest> {
  mkdirSync(cfg.backupRoot, { recursive: true });
  const name = `sati-backup-${stamp()}-${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`;
  const tmp = path.join(cfg.backupRoot, `.${name}.partial`);
  const final = path.join(cfg.backupRoot, name);
  mkdirSync(tmp, { recursive: true });
  const prisma = new PrismaClient({ datasources: { db: { url: cfg.databaseUrl } } });
  try {
    const conn = pgConnection(cfg.databaseUrl);
    const { stdout: ver } = await run(cfg.pgDump, ['--version'], { env: conn.env });
    // Đếm trước khi dump (để đối chiếu khi phục hồi); trong lúc sao lưu không nên thao tác dữ liệu
    const counts = await dbCounts(prisma);
    const migs = await migrations(prisma);
    await run(cfg.pgDump, ['--format=custom', '--no-owner', '--no-acl', '--compress=6', `--file=${path.join(tmp, DB_FILE)}`, `--dbname=${conn.url}`], { env: conn.env, timeout: TIMEOUT, maxBuffer: 16 * 1024 * 1024 });
    const storageAbs = path.resolve(cfg.storageRoot);
    const tarArgs = ['-czf', path.join(tmp, STORAGE_FILE), ...EXCLUDE_DIRS.map((d) => `--exclude=./${d}`), `--exclude=./${PRE_RESTORE_PREFIX}*`, '-C', storageAbs, '.'];
    if (!existsSync(storageAbs)) mkdirSync(storageAbs, { recursive: true });
    await run('tar', tarArgs, { timeout: TIMEOUT, maxBuffer: 16 * 1024 * 1024 });
    const files = [];
    for (const f of [DB_FILE, STORAGE_FILE]) {
      const abs = path.join(tmp, f);
      files.push({ name: f, bytes: statSync(abs).size, sha256: await sha256File(abs) });
    }
    const storageFileCount = excludedTopDirs(storageAbs).reduce((n, d) => n - countFiles(path.join(storageAbs, d)), countFiles(storageAbs));
    const manifest: BackupManifest = {
      format: 1, name, createdAt: new Date().toISOString(), trigger: opts.trigger, createdBy: opts.createdBy, appVersion: opts.appVersion,
      pgDumpVersion: ver.trim(), migrations: migs, counts, files, storageFileCount, note: opts.note ?? null,
    };
    writeFileSync(path.join(tmp, MANIFEST), JSON.stringify(manifest, null, 2));
    renameSync(tmp, final);
    return manifest;
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    throw e;
  } finally {
    await prisma.$disconnect();
  }
}

export function readManifest(backupRoot: string, name: string): BackupManifest {
  if (!isBackupName(name)) throw new Error('Tên bản sao lưu không hợp lệ');
  const file = path.join(backupRoot, name, MANIFEST);
  if (!existsSync(file)) throw new Error(`Không tìm thấy bản sao lưu ${name}`);
  return JSON.parse(readFileSync(file, 'utf8')) as BackupManifest;
}

export function listBackups(backupRoot: string): BackupManifest[] {
  if (!existsSync(backupRoot)) return [];
  return readdirSync(backupRoot)
    .filter((n) => isBackupName(n) && existsSync(path.join(backupRoot, n, MANIFEST)))
    .map((n) => { try { return readManifest(backupRoot, n); } catch { return null; } })
    .filter((m): m is BackupManifest => !!m)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface VerifyResult { name: string; ok: boolean; checks: { check: string; ok: boolean; detail: string }[] }

/** Kiểm tra toàn vẹn: SHA-256 từng file, pg_restore đọc được mục lục dump, tar đọc được danh sách file. */
export async function verifyBackup(cfg: BackupConfig, name: string): Promise<VerifyResult> {
  const m = readManifest(cfg.backupRoot, name);
  const dir = path.join(cfg.backupRoot, name);
  const checks: VerifyResult['checks'] = [];
  for (const f of m.files) {
    const abs = path.join(dir, f.name);
    if (!existsSync(abs)) { checks.push({ check: `SHA-256 ${f.name}`, ok: false, detail: 'Thiếu file' }); continue; }
    const h = await sha256File(abs);
    checks.push({ check: `SHA-256 ${f.name}`, ok: h === f.sha256, detail: h === f.sha256 ? 'Khớp' : `Không khớp (file đã bị sửa hoặc hỏng)` });
  }
  try {
    const { stdout } = await run(cfg.pgRestore, ['--list', path.join(dir, DB_FILE)], { maxBuffer: 64 * 1024 * 1024, timeout: TIMEOUT });
    const tables = (stdout.match(/ TABLE DATA /g) ?? []).length;
    checks.push({ check: 'Đọc file database', ok: tables > 0, detail: `${tables} bảng có dữ liệu` });
  } catch (e) {
    checks.push({ check: 'Đọc file database', ok: false, detail: (e as Error).message.slice(0, 200) });
  }
  try {
    const { stdout } = await run('tar', ['-tzf', path.join(dir, STORAGE_FILE)], { maxBuffer: 256 * 1024 * 1024, timeout: TIMEOUT });
    const n = stdout.split('\n').filter((l) => l && !l.endsWith('/') && !l.endsWith('.gitkeep')).length;
    checks.push({ check: 'Đọc file lưu trữ', ok: n === m.storageFileCount, detail: `${n} file (manifest: ${m.storageFileCount})` });
  } catch (e) {
    checks.push({ check: 'Đọc file lưu trữ', ok: false, detail: (e as Error).message.slice(0, 200) });
  }
  return { name, ok: checks.every((c) => c.ok), checks };
}

/**
 * Phục hồi vào database đích (mặc định database đang dùng) + thư mục lưu trữ.
 * - Kiểm tra toàn vẹn trước; sai → dừng, không đụng dữ liệu.
 * - Thư mục lưu trữ hiện tại được đổi tên thành `<storage>.truoc-phuc-hoi-<thời điểm>` (không xóa).
 * - Database: pg_restore --clean --if-exists trong MỘT giao dịch (lỗi → giữ nguyên dữ liệu cũ).
 * - Sau phục hồi: đếm bản ghi, so với manifest.
 */
export async function restoreBackup(cfg: BackupConfig, name: string, opts: { targetDatabaseUrl?: string; targetStorageRoot?: string } = {}) {
  const v = await verifyBackup(cfg, name);
  if (!v.ok) throw new Error(`Bản sao lưu không toàn vẹn: ${v.checks.filter((c) => !c.ok).map((c) => `${c.check}: ${c.detail}`).join('; ')}`);
  const m = readManifest(cfg.backupRoot, name);
  const dir = path.join(cfg.backupRoot, name);
  const dbUrl = opts.targetDatabaseUrl ?? cfg.databaseUrl;
  const conn = pgConnection(dbUrl);
  await run(cfg.pgRestore, ['--clean', '--if-exists', '--no-owner', '--no-acl', '--single-transaction', '--exit-on-error', `--dbname=${conn.url}`, path.join(dir, DB_FILE)], { env: conn.env, timeout: TIMEOUT, maxBuffer: 64 * 1024 * 1024 });

  const storage = path.resolve(opts.targetStorageRoot ?? cfg.storageRoot);
  let movedTo: string | null = null;
  const current = existsSync(storage) ? readdirSync(storage).filter((e) => !e.startsWith(PRE_RESTORE_PREFIX)) : [];
  if (current.length) {
    const when = stamp();
    try {
      movedTo = `${storage}.truoc-phuc-hoi-${when}`;
      renameSync(storage, movedTo);
    } catch (e) {
      // Thư mục là điểm gắn (Docker volume / ổ khác) → không đổi tên được: chuyển nội dung vào thư mục con
      const code = (e as NodeJS.ErrnoException).code;
      if (code !== 'EBUSY' && code !== 'EXDEV' && code !== 'EPERM' && code !== 'EACCES') throw e;
      movedTo = path.join(storage, `${PRE_RESTORE_PREFIX}${when}`);
      mkdirSync(movedTo);
      for (const entry of current) renameSync(path.join(storage, entry), path.join(movedTo, entry));
    }
  }
  mkdirSync(storage, { recursive: true });
  await run('tar', ['-xzf', path.join(dir, STORAGE_FILE), '-C', storage], { timeout: TIMEOUT, maxBuffer: 16 * 1024 * 1024 });
  for (const d of EXCLUDE_DIRS) mkdirSync(path.join(storage, d), { recursive: true });

  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
  try {
    const counts = await dbCounts(prisma);
    const diff = Object.entries(m.counts).filter(([k, n]) => counts[k] !== n).map(([k, n]) => `${k}: ${counts[k]} ≠ ${n}`);
    return { name, counts, countsMatch: diff.length === 0, diff, previousStorageMovedTo: movedTo };
  } finally {
    await prisma.$disconnect();
  }
}

/** Giữ lại `keep` bản tự động mới nhất; bản tạo tay không bao giờ tự xóa. */
export function pruneAutoBackups(backupRoot: string, keep: number): string[] {
  const auto = listBackups(backupRoot).filter((m) => m.trigger === 'AUTO');
  const removed: string[] = [];
  for (const m of auto.slice(keep)) {
    rmSync(path.join(backupRoot, m.name), { recursive: true, force: true });
    removed.push(m.name);
  }
  return removed;
}
