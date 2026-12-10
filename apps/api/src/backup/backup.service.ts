import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { existsSync, rmSync } from 'node:fs';
import * as path from 'node:path';
import { loadEnv } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';
import { createBackup, isBackupName, listBackups, pruneAutoBackups, readManifest, verifyBackup, type BackupConfig, type BackupManifest } from './backup-core';

export const APP_VERSION = '0.9.0';

export function backupConfig(): BackupConfig {
  const env = loadEnv();
  return { databaseUrl: env.DATABASE_URL, storageRoot: env.storageRootAbs, backupRoot: env.backupRootAbs, pgDump: env.PG_DUMP_PATH, pgRestore: env.PG_RESTORE_PATH };
}

@Injectable()
export class BackupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BackupService.name);
  private running: Promise<BackupManifest> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private lastAuto: { at: string; ok: boolean; message: string } | null = null;

  constructor(private readonly audit: AuditService, private readonly currentUser: CurrentUserService) {}

  onModuleInit() {
    const hours = loadEnv().BACKUP_INTERVAL_HOURS;
    if (hours > 0 && process.env.NODE_ENV !== 'test') {
      this.timer = setInterval(() => void this.autoBackup(), hours * 3600_000);
      this.timer.unref();
      this.logger.log(`Sao lưu tự động mỗi ${hours} giờ, giữ ${loadEnv().BACKUP_KEEP} bản`);
    }
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  status() {
    const env = loadEnv();
    return {
      backupRoot: env.backupRootAbs, intervalHours: env.BACKUP_INTERVAL_HOURS, keep: env.BACKUP_KEEP,
      running: !!this.running, lastAuto: this.lastAuto, backups: listBackups(env.backupRootAbs).map((m) => ({ ...m, totalBytes: m.files.reduce((s, f) => s + f.bytes, 0) })),
    };
  }

  async create(note: string | null, trigger: 'MANUAL' | 'AUTO' = 'MANUAL') {
    if (this.running) throw new BadRequestException('Đang có một lần sao lưu chạy – chờ hoàn tất');
    const userId = trigger === 'MANUAL' ? await this.currentUser.getId() : null;
    const who = trigger === 'MANUAL' ? this.currentUser.getName() : 'Sao lưu tự động';
    this.running = createBackup(backupConfig(), { trigger, createdBy: who, appVersion: APP_VERSION, note });
    try {
      const m = await this.running;
      await this.audit.log({ entityType: 'backup', entityId: m.name, action: 'CREATE', after: { trigger, files: m.files, counts: m.counts }, userId });
      return m;
    } catch (e) {
      const msg = (e as Error).message;
      this.logger.error(`Sao lưu lỗi: ${msg}`);
      if (/ENOENT|not found|không tìm thấy/i.test(msg)) throw new ServiceUnavailableException('Máy chủ chưa có công cụ pg_dump / tar (cài gói postgresql-client) hoặc đặt PG_DUMP_PATH');
      throw new ServiceUnavailableException(`Sao lưu không thành công: ${msg.slice(0, 300)}`);
    } finally {
      this.running = null;
    }
  }

  async autoBackup() {
    try {
      const m = await this.create('Sao lưu tự động theo lịch', 'AUTO');
      const removed = pruneAutoBackups(loadEnv().backupRootAbs, loadEnv().BACKUP_KEEP);
      this.lastAuto = { at: new Date().toISOString(), ok: true, message: `${m.name}${removed.length ? ` (xóa ${removed.length} bản tự động cũ)` : ''}` };
    } catch (e) {
      this.lastAuto = { at: new Date().toISOString(), ok: false, message: (e as Error).message };
    }
  }

  async verify(name: string) {
    this.assertExists(name);
    const r = await verifyBackup(backupConfig(), name);
    await this.audit.log({ entityType: 'backup', entityId: name, action: 'VERIFY', after: r, userId: await this.currentUser.getId() });
    return r;
  }

  filePath(name: string, file: string) {
    const m = this.assertExists(name);
    const f = m.files.find((x) => x.name === file);
    if (!f) throw new NotFoundException('Không có file này trong bản sao lưu');
    return { abs: path.join(loadEnv().backupRootAbs, name, f.name), ...f };
  }

  async remove(name: string, confirm: boolean) {
    if (!confirm) throw new BadRequestException('Cần xác nhận trước khi xóa bản sao lưu');
    const m = this.assertExists(name);
    rmSync(path.join(loadEnv().backupRootAbs, name), { recursive: true, force: true });
    await this.audit.log({ entityType: 'backup', entityId: name, action: 'DELETE', before: { createdAt: m.createdAt, trigger: m.trigger }, userId: await this.currentUser.getId() });
    return { name, deleted: true };
  }

  private assertExists(name: string) {
    if (!isBackupName(name) || !existsSync(path.join(loadEnv().backupRootAbs, name))) throw new NotFoundException('Không tìm thấy bản sao lưu');
    return readManifest(loadEnv().backupRootAbs, name);
  }
}
