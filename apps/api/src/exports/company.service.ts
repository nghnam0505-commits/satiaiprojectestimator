import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { CompanySettings } from '@sati/shared-types';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';
import { StorageService } from '../documents/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CompanyHeader, DocModel } from './doc-model';

const KEY = 'company';
const LOGO_KEY = 'company_logo';
const MAX_LOGO = 2 * 1024 * 1024;
interface LogoInfo { path: string; mime: 'image/png' | 'image/jpeg'; size: number; sha256: string; fileName: string }

/** Thông tin doanh nghiệp in trên hồ sơ xuất (Phần 11: cấu hình logo, tên công ty, thông tin doanh nghiệp). Không có giá trị mặc định. */
@Injectable()
export class CompanyService {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService, private readonly audit: AuditService, private readonly currentUser: CurrentUserService) {}

  async get() {
    const [c, l] = await Promise.all([this.prisma.systemSetting.findUnique({ where: { key: KEY } }), this.prisma.systemSetting.findUnique({ where: { key: LOGO_KEY } })]);
    const logo = l?.value as unknown as LogoInfo | undefined;
    return { company: (c?.value as unknown as CompanySettings) ?? null, logo: logo ? { fileName: logo.fileName, mime: logo.mime, size: logo.size, updatedAt: l!.updatedAt } : null };
  }

  async update(input: CompanySettings) {
    const userId = await this.currentUser.getId();
    const before = await this.prisma.systemSetting.findUnique({ where: { key: KEY } });
    const value = input as unknown as Prisma.InputJsonValue;
    await this.prisma.systemSetting.upsert({ where: { key: KEY }, create: { key: KEY, value, updatedBy: userId }, update: { value, updatedBy: userId } });
    await this.audit.log({ entityType: 'system_setting', entityId: 'company', action: 'UPDATE_COMPANY', before: before?.value ?? null, after: input, userId });
    return this.get();
  }

  /** Lưu logo (PNG/JPEG ≤ 2 MB, kiểm tra chữ ký file). File cũ được giữ lại, không ghi đè. */
  async setLogo(file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('Chưa chọn file logo');
    try {
      if (file.size > MAX_LOGO) throw new BadRequestException('Logo tối đa 2 MB');
      const head = Buffer.alloc(4);
      const fh = await fs.open(file.path, 'r');
      await fh.read(head, 0, 4, 0);
      await fh.close();
      const isPng = head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      const isJpg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpg) throw new BadRequestException('Logo phải là ảnh PNG hoặc JPEG');
      const buf = await fs.readFile(file.path);
      const sha256 = createHash('sha256').update(buf).digest('hex');
      const rel = path.posix.join('settings', `logo-${Date.now()}.${isPng ? 'png' : 'jpg'}`);
      const abs = this.storage.resolve(rel);
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, buf, { flag: 'wx' });
      const info: LogoInfo = { path: rel, mime: isPng ? 'image/png' : 'image/jpeg', size: buf.length, sha256, fileName: file.originalname };
      const userId = await this.currentUser.getId();
      const value = info as unknown as Prisma.InputJsonValue;
      await this.prisma.systemSetting.upsert({ where: { key: LOGO_KEY }, create: { key: LOGO_KEY, value, updatedBy: userId }, update: { value, updatedBy: userId } });
      await this.audit.log({ entityType: 'system_setting', entityId: 'company', action: 'UPDATE_COMPANY_LOGO', after: { path: rel, sha256 }, userId });
      return this.get();
    } finally {
      await this.storage.removeTemp(file.path);
    }
  }

  async removeLogo() {
    const userId = await this.currentUser.getId();
    await this.prisma.systemSetting.deleteMany({ where: { key: LOGO_KEY } });
    await this.audit.log({ entityType: 'system_setting', entityId: 'company', action: 'REMOVE_COMPANY_LOGO', userId });
    return this.get();
  }

  async logoFile(): Promise<{ abs: string; mime: string } | null> {
    const l = await this.prisma.systemSetting.findUnique({ where: { key: LOGO_KEY } });
    if (!l) return null;
    const info = l.value as unknown as LogoInfo;
    return { abs: this.storage.resolve(info.path), mime: info.mime };
  }

  async header(): Promise<{ company: CompanyHeader | null; logo: DocModel['logo'] }> {
    const { company } = await this.get();
    const f = await this.logoFile();
    let logo: DocModel['logo'] = null;
    if (f) logo = await fs.readFile(f.abs).then((data) => ({ data, ext: f.mime === 'image/png' ? ('png' as const) : ('jpeg' as const) })).catch(() => null);
    return { company: company ? { ...company } : null, logo };
  }
}
