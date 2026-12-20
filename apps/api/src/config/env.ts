import * as path from 'node:path';
import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, 'Thiếu DATABASE_URL'),
  API_PORT: z.coerce.number().int().default(4000),
  API_HOST: z.string().default('127.0.0.1'),
  STORAGE_ROOT: z.string().default('./storage'),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(2048).default(100),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  DEFAULT_USER_EMAIL: z.string().email().default('admin@satigroup.local'),
  DOCUMENT_PROCESSOR_URL: z.string().url().default('http://localhost:8001'),
  /** Khóa mã hóa API Key AI (base64 của 32 byte). Trống = chưa lưu được API Key */
  APP_ENCRYPTION_KEY: z.string().optional().default(''),
  AI_TIMEOUT_MS: z.coerce.number().int().min(5000).max(600000).default(120000),
  /** Sprint 9 – đăng nhập */
  SESSION_IDLE_HOURS: z.coerce.number().min(0.05).max(720).default(12),
  SESSION_MAX_DAYS: z.coerce.number().min(0.1).max(90).default(7),
  /** true khi chạy sau HTTPS (cookie chỉ gửi qua HTTPS) */
  COOKIE_SECURE: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  /** Đường dẫn cookie phiên. Khi chạy chung domain với PMS dưới /du-toan, đặt /du-toan để không lẫn cookie */
  COOKIE_PATH: z.string().startsWith('/').default('/'),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(50).default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  /** Sprint 9 – sao lưu */
  BACKUP_ROOT: z.string().default('./backups'),
  /** 0 = tắt sao lưu tự động */
  BACKUP_INTERVAL_HOURS: z.coerce.number().min(0).max(720).default(0),
  BACKUP_KEEP: z.coerce.number().int().min(1).max(365).default(14),
  PG_DUMP_PATH: z.string().default('pg_dump'),
  PG_RESTORE_PATH: z.string().default('pg_restore'),
});

export type AppEnv = z.infer<typeof envSchema> & { storageRootAbs: string; backupRootAbs: string };

let cached: AppEnv | null = null;

/** Đọc và kiểm tra biến môi trường một lần. Lỗi cấu hình sẽ dừng ứng dụng ngay khi khởi động. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  if (cached && source === process.env) return cached;
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Cấu hình môi trường không hợp lệ: ${msg}`);
  }
  // STORAGE_ROOT tương đối được tính từ thư mục gốc repo (2 cấp trên apps/api)
  const repoRoot = path.resolve(__dirname, '..', '..', '..', '..');
  const storageRootAbs = path.isAbsolute(parsed.data.STORAGE_ROOT)
    ? parsed.data.STORAGE_ROOT
    : path.resolve(repoRoot, parsed.data.STORAGE_ROOT);
  const backupRootAbs = path.isAbsolute(parsed.data.BACKUP_ROOT) ? parsed.data.BACKUP_ROOT : path.resolve(repoRoot, parsed.data.BACKUP_ROOT);
  const env = { ...parsed.data, storageRootAbs, backupRootAbs };
  if (source === process.env) cached = env;
  return env;
}

export function resetEnvCache() {
  cached = null;
}
