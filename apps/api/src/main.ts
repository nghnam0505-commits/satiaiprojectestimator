import 'reflect-metadata';
import { existsSync } from 'node:fs';
import * as path from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { appLogger, configureApp } from './bootstrap';
import { loadEnv } from './config/env';

// Nạp .env ở thư mục gốc repo khi chạy trực tiếp trên PC (Docker truyền biến môi trường riêng).
const rootEnv = path.resolve(__dirname, '..', '..', '..', '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

async function main() {
  const env = loadEnv();
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });
  configureApp(app);
  await app.listen(env.API_PORT, env.API_HOST);
  appLogger.log(`API đang chạy tại http://${env.API_HOST}:${env.API_PORT}/api`);
}

main().catch((e) => {
  console.error('Không khởi động được API:', e);
  process.exit(1);
});
