import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { loadEnv } from '../config/env';

/**
 * Lưu file dự án trên ổ đĩa local: STORAGE_ROOT/projects/<projectId>/<documentId>/v<NNN>_<tên file>.
 * Không bao giờ ghi đè file đã có (mỗi phiên bản một file riêng).
 * Có thể thay bằng S3/MinIO khi lên VPS mà không đổi interface.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  readonly root = loadEnv().storageRootAbs;

  async onModuleInit() {
    for (const d of ['projects', 'exports', 'backups', 'temp']) {
      await fs.mkdir(path.join(this.root, d), { recursive: true });
    }
    this.logger.log(`Thư mục lưu trữ: ${this.root}`);
  }

  get tempDir() {
    return path.join(this.root, 'temp');
  }

  async sha256(filePath: string): Promise<string> {
    const hash = createHash('sha256');
    await new Promise<void>((resolve, reject) => {
      createReadStream(filePath).on('data', (c) => hash.update(c)).on('end', resolve).on('error', reject);
    });
    return hash.digest('hex');
  }

  /** Di chuyển file tạm vào vị trí chính thức, trả về đường dẫn tương đối (dấu /). */
  async storeVersion(tempPath: string, projectId: string, documentId: string, versionNo: number, originalName: string) {
    const rel = path.posix.join('projects', projectId, documentId, `v${String(versionNo).padStart(3, '0')}_${safeFileName(originalName)}`);
    const abs = this.resolve(rel);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    try {
      await fs.access(abs);
      throw new Error(`File đích đã tồn tại, không ghi đè: ${rel}`);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    try {
      await fs.rename(tempPath, abs);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e;
      await fs.copyFile(tempPath, abs);
      await fs.unlink(tempPath);
    }
    return rel;
  }

  /** Chuyển đường dẫn tương đối thành tuyệt đối, chặn path traversal. */
  resolve(rel: string): string {
    const abs = path.resolve(this.root, rel);
    if (!abs.startsWith(path.resolve(this.root) + path.sep)) throw new Error('Đường dẫn file không hợp lệ');
    return abs;
  }

  async removeTemp(p?: string) {
    if (p) await fs.unlink(p).catch(() => undefined);
  }
}

/** Giữ ký tự tiếng Việt, bỏ ký tự nguy hiểm cho hệ thống file (Windows/Linux). */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex -- cố ý loại ký tự điều khiển khỏi tên file
  const base = name.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim();
  const cleaned = base.replace(/^\.+/, '').slice(-150);
  return cleaned || 'file';
}

/** Multer giải mã tên file theo latin1; chuyển lại UTF-8 để giữ tiếng Việt. */
export function decodeOriginalName(name: string): string {
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('�') ? name : decoded.normalize('NFC');
}
