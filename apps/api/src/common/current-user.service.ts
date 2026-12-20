import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { loadEnv } from '../config/env';
import { requestContext } from '../auth/request-context';

/**
 * Người dùng đang thao tác (ghi created_by / audit).
 * - Trong request: người dùng đã đăng nhập (đặt bởi AuthGuard, Sprint 9).
 * - Ngoài request (tác vụ nền như sao lưu tự động): người dùng hệ thống DEFAULT_USER_EMAIL.
 */
@Injectable()
export class CurrentUserService {
  private systemId: string | null = null;
  constructor(private readonly prisma: PrismaService) {}

  async getId(): Promise<string> {
    const u = requestContext.getStore()?.user;
    if (u) return u.id;
    return this.getSystemId();
  }

  /** Họ tên người đang đăng nhập (null nếu là tác vụ hệ thống) */
  getName(): string | null {
    return requestContext.getStore()?.user?.fullName ?? null;
  }

  private async getSystemId(): Promise<string> {
    if (this.systemId) return this.systemId;
    const email = loadEnv().DEFAULT_USER_EMAIL;
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) throw new InternalServerErrorException(`Chưa có người dùng hệ thống ${email}. Hãy chạy "pnpm db:seed".`);
    this.systemId = user.id;
    return user.id;
  }
}
