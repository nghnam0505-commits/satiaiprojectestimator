import { BadRequestException, Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { loadEnv } from '../config/env';

/**
 * Mã hóa API Key bằng AES-256-GCM với APP_ENCRYPTION_KEY (chỉ ở backend).
 * Định dạng lưu: `v1:<iv b64>:<tag b64>:<ciphertext b64>`. Không bao giờ ghi key ra log hay trả về frontend.
 */
@Injectable()
export class CryptoService {
  private key(): Buffer {
    const raw = loadEnv().APP_ENCRYPTION_KEY;
    if (!raw) throw new BadRequestException('Chưa cấu hình APP_ENCRYPTION_KEY trong file .env – không thể lưu API Key an toàn (xem docs/AI_PROVIDER_GUIDE.md)');
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32) throw new BadRequestException('APP_ENCRYPTION_KEY phải là 32 byte dạng base64 (xem docs/AI_PROVIDER_GUIDE.md)');
    return key;
  }

  isConfigured(): boolean {
    try {
      this.key();
      return true;
    } catch {
      return false;
    }
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), enc.toString('base64')].join(':');
  }

  decrypt(stored: string): string {
    const [v, iv, tag, data] = stored.split(':');
    if (v !== 'v1' || !iv || !tag || !data) throw new Error('API Key lưu sai định dạng');
    try {
      const d = createDecipheriv('aes-256-gcm', this.key(), Buffer.from(iv, 'base64'));
      d.setAuthTag(Buffer.from(tag, 'base64'));
      return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
    } catch {
      throw new BadRequestException('Không giải mã được API Key – APP_ENCRYPTION_KEY đã bị thay đổi? Hãy nhập lại API Key');
    }
  }
}
