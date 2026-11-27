import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { loadEnv } from '../config/env';

/**
 * Phase 1: một người dùng chính trên một máy tính, API chỉ lắng nghe localhost.
 * Service này trả về người dùng mặc định (DEFAULT_USER_EMAIL) để ghi created_by/audit.
 * Khi bổ sung đăng nhập (Phase 1 – Sprint 8 / Phase 2), chỉ cần thay service này bằng
 * người dùng lấy từ phiên đăng nhập; các module nghiệp vụ không phải sửa.
 */
@Injectable()
export class CurrentUserService {
  private cachedId: string | null = null;
  constructor(private readonly prisma: PrismaService) {}

  async getId(): Promise<string> {
    if (this.cachedId) return this.cachedId;
    const email = loadEnv().DEFAULT_USER_EMAIL;
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new InternalServerErrorException(`Chưa có người dùng mặc định ${email}. Hãy chạy "pnpm db:seed".`);
    }
    this.cachedId = user.id;
    return user.id;
  }
}
