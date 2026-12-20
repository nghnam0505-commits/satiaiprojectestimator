import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { loadEnv } from '../config/env';
import { AuthService, SESSION_COOKIE } from './auth.service';
import { ALLOW_PW_CHANGE_KEY, PERM_KEY, PUBLIC_KEY, type PermMeta } from './decorators';
import { requestContext } from './request-context';

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Kiểm tra cho MỌI request (APP_GUARD):
 * 1) chặn request ghi từ trang web lạ (Origin không nằm trong CORS_ORIGIN) – chống CSRF;
 * 2) phải đăng nhập (trừ @Public);
 * 3) mật khẩu tạm → chỉ được đổi mật khẩu;
 * 4) đủ quyền theo @Perm (thiếu khai báo quyền → từ chối, không mặc định cho phép).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger(AuthGuard.name);
  constructor(private readonly reflector: Reflector, private readonly auth: AuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request>();
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (!SAFE.has(req.method)) {
      const origin = req.headers.origin;
      const allowed = loadEnv().CORS_ORIGIN.split(',').map((s) => s.trim());
      if (origin && origin !== 'null' && !allowed.includes(origin)) throw new ForbiddenException('Yêu cầu từ trang web không được phép');
    }
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;

    const user = await this.auth.resolve(readCookie(req, SESSION_COOKIE));
    if (!user) throw new UnauthorizedException({ message: 'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập', code: 'UNAUTHENTICATED' });
    const store = requestContext.getStore();
    if (store) store.user = user;
    (req as Request & { user?: typeof user }).user = user;

    if (user.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(ALLOW_PW_CHANGE_KEY, targets)) {
      throw new ForbiddenException({ message: 'Bạn cần đổi mật khẩu tạm trước khi tiếp tục', code: 'PASSWORD_CHANGE_REQUIRED' });
    }
    const meta = this.reflector.getAllAndOverride<PermMeta | 'AUTH_ONLY'>(PERM_KEY, targets);
    if (meta === undefined) {
      this.logger.error(`Thiếu khai báo quyền: ${ctx.getClass().name}.${ctx.getHandler().name}`);
      throw new ForbiddenException('Chức năng chưa được khai báo quyền');
    }
    if (meta === 'AUTH_ONLY') return true;
    const need = SAFE.has(req.method) ? meta.read : meta.write;
    const missing = need.filter((p) => !user.permissions.has(p));
    if (missing.length) throw new ForbiddenException({ message: `Bạn không có quyền thực hiện thao tác này (cần: ${missing.join(', ')})`, code: 'FORBIDDEN', missing });
    return true;
  }
}
