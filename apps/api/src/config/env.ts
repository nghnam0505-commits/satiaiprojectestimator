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
});

export type AppEnv = z.infer<typeof envSchema> & { storageRootAbs: string };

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
  const env = { ...parsed.data, storageRootAbs };
  if (source === process.env) cached = env;
  return env;
}

export function resetEnvCache() {
  cached = null;
}
