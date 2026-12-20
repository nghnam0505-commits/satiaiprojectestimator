/**
 * Công cụ dòng lệnh sao lưu / phục hồi (chạy khi cần phục hồi, hoặc lập lịch bằng Task Scheduler / cron).
 *   node apps/api/dist/backup/cli.js backup [--note "..."]
 *   node apps/api/dist/backup/cli.js list
 *   node apps/api/dist/backup/cli.js verify <tên-bản-sao-lưu>
 *   node apps/api/dist/backup/cli.js restore <tên-bản-sao-lưu> --yes     (DỪNG ứng dụng trước khi phục hồi)
 * Đọc cấu hình từ .env ở thư mục gốc (DATABASE_URL, STORAGE_ROOT, BACKUP_ROOT, PG_DUMP_PATH, PG_RESTORE_PATH).
 */
/* eslint-disable no-console -- công cụ dòng lệnh: in kết quả ra màn hình */
import { existsSync } from 'node:fs';
import * as path from 'node:path';
import { loadEnv } from '../config/env';
import { createBackup, listBackups, restoreBackup, verifyBackup } from './backup-core';
import { APP_VERSION, backupConfig } from './backup.service';

const rootEnv = path.resolve(__dirname, '..', '..', '..', '..', '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

async function main(argv: string[]) {
  const [cmd, arg] = argv;
  loadEnv();
  const cfg = backupConfig();
  if (cmd === 'backup') {
    const i = argv.indexOf('--note');
    const m = await createBackup(cfg, { trigger: 'CLI', createdBy: 'Dòng lệnh', appVersion: APP_VERSION, note: i > 0 ? argv[i + 1] ?? null : null });
    console.log(`Đã sao lưu: ${path.join(cfg.backupRoot, m.name)}`);
    for (const f of m.files) console.log(`  ${f.name}  ${f.bytes} byte  sha256=${f.sha256}`);
    return 0;
  }
  if (cmd === 'list') {
    for (const m of listBackups(cfg.backupRoot)) console.log(`${m.name}  ${m.createdAt}  ${m.trigger}  ${m.counts.projects ?? 0} dự án  ${m.storageFileCount} file`);
    return 0;
  }
  if (cmd === 'verify' && arg) {
    const r = await verifyBackup(cfg, arg);
    for (const c of r.checks) console.log(`${c.ok ? 'ĐẠT ' : 'LỖI '} ${c.check}: ${c.detail}`);
    console.log(r.ok ? 'Bản sao lưu toàn vẹn.' : 'Bản sao lưu KHÔNG toàn vẹn – không dùng để phục hồi.');
    return r.ok ? 0 : 2;
  }
  if (cmd === 'restore' && arg) {
    if (!argv.includes('--yes')) {
      console.error('Phục hồi sẽ THAY TOÀN BỘ dữ liệu hiện tại bằng dữ liệu trong bản sao lưu.');
      console.error('Hãy dừng ứng dụng (API, web) trước. Hệ thống sẽ tự sao lưu dữ liệu hiện tại trước khi phục hồi.');
      console.error(`Chạy lại với --yes để xác nhận: restore ${arg} --yes`);
      return 1;
    }
    console.log('Kiểm tra bản sao lưu và sao lưu dữ liệu hiện tại trước khi phục hồi...');
    const safety = await createBackup(cfg, { trigger: 'PRE_RESTORE', createdBy: 'Dòng lệnh', appVersion: APP_VERSION, note: `Trước khi phục hồi ${arg}` });
    console.log(`  Dữ liệu hiện tại đã lưu: ${safety.name}`);
    const r = await restoreBackup(cfg, arg);
    console.log(`Đã phục hồi ${arg}.`);
    if (r.previousStorageMovedTo) console.log(`  Thư mục file cũ giữ tại: ${r.previousStorageMovedTo}`);
    console.log(r.countsMatch ? '  Số bản ghi khớp với bản sao lưu.' : `  CẢNH BÁO số bản ghi lệch: ${r.diff.join('; ')}`);
    return r.countsMatch ? 0 : 3;
  }
  console.log('Cách dùng: backup [--note "..."] | list | verify <tên> | restore <tên> --yes');
  return 1;
}

main(process.argv.slice(2)).then((code) => process.exit(code)).catch((e) => {
  console.error(`Lỗi: ${(e as Error).message}`);
  process.exit(1);
});
