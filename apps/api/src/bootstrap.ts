import { INestApplication, Logger } from '@nestjs/common';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { loadEnv } from './config/env';

// BigInt (dung lượng file) → chuỗi khi trả JSON
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function (this: bigint) {
  return this.toString();
};

/** Cấu hình dùng chung cho main.ts và integration test. */
export function configureApp(app: INestApplication) {
  const env = loadEnv();
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors({ origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()), credentials: true, exposedHeaders: ['Content-Disposition', 'X-Content-SHA256'] });
  app.enableShutdownHooks();
  return app;
}

export const appLogger = new Logger('SATI');
