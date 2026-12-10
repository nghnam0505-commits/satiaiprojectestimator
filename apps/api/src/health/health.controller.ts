import { Controller, Get } from '@nestjs/common';
import * as fs from 'node:fs/promises';
import { PrismaService } from '../prisma/prisma.service';
import { loadEnv } from '../config/env';
import { Public } from '../auth/decorators';

@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Kiểm tra kết nối database, thư mục lưu trữ và document-processor. */
  @Get()
  async check() {
    const env = loadEnv();
    const result: Record<string, { ok: boolean; detail?: string }> = {};
    try {
      const rows = await this.prisma.$queryRaw<{ version: string }[]>`SELECT version()`;
      const migrations = await this.prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL`;
      result.database = { ok: true, detail: `${rows[0].version.split(',')[0]} – ${migrations[0].n} migration` };
    } catch (e) {
      result.database = { ok: false, detail: (e as Error).message.split('\n')[0] };
    }
    try {
      await fs.access(env.storageRootAbs, fs.constants.W_OK);
      result.storage = { ok: true, detail: env.storageRootAbs };
    } catch {
      result.storage = { ok: false, detail: `Không ghi được vào ${env.storageRootAbs}` };
    }
    try {
      const r = await fetch(`${env.DOCUMENT_PROCESSOR_URL}/health`, { signal: AbortSignal.timeout(2000) });
      result.documentProcessor = { ok: r.ok, detail: r.ok ? 'Đang chạy' : `HTTP ${r.status}` };
    } catch {
      result.documentProcessor = { ok: false, detail: 'Chưa chạy (chỉ cần cho phân tích Excel/PDF)' };
    }
    return { status: result.database.ok && result.storage.ok ? 'ok' : 'error', time: new Date().toISOString(), checks: result };
  }
}
