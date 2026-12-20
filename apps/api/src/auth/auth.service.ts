import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { PERMISSIONS, type AuthMe, type ChangePasswordInput, type LoginInput, type PermissionCode, type SetupInput } from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { loadEnv } from '../config/env';
import { burnPasswordTime, hashPassword, verifyPassword } from './password';
import type { RequestUser } from './request-context';

export const SESSION_COOKIE = 'sati_session';
const LOGIN_FAILED = 'Email hoặc mật khẩu không đúng';
const TOUCH_EVERY_MS = 5 * 60 * 1000;

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

const userInclude = { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } } as const;

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /** Còn cần tạo quản trị viên lần đầu? (chưa có người dùng nào đặt mật khẩu) */
  async setupRequired(): Promise<boolean> {
    return (await this.prisma.user.count({ where: { passwordHash: { not: null }, deletedAt: null } })) === 0;
  }

  /** Tạo / kích hoạt quản trị viên đầu tiên. Chỉ chạy được khi chưa có ai có mật khẩu. */
  async setup(input: SetupInput, meta: { ip?: string; userAgent?: string }) {
    const hash = await hashPassword(input.password);
    const user = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');
      if ((await tx.user.count({ where: { passwordHash: { not: null }, deletedAt: null } })) > 0) {
        throw new ConflictException('Hệ thống đã có quản trị viên – hãy đăng nhập');
      }
      const admin = await tx.role.findUniqueOrThrow({ where: { code: 'ADMIN' } });
      const existing = await tx.user.findUnique({ where: { email: input.email } });
      const u = existing
        ? await tx.user.update({ where: { id: existing.id }, data: { fullName: input.fullName, passwordHash: hash, passwordChangedAt: new Date(), lastLoginAt: new Date(), isActive: true, deletedAt: null } })
        : await tx.user.create({ data: { email: input.email, fullName: input.fullName, passwordHash: hash, passwordChangedAt: new Date(), lastLoginAt: new Date() } });
      await tx.userRole.upsert({ where: { userId_roleId: { userId: u.id, roleId: admin.id } }, update: {}, create: { userId: u.id, roleId: admin.id } });
      await this.audit.log({ entityType: 'user', entityId: u.id, action: 'SETUP_ADMIN', after: { email: u.email, fullName: u.fullName }, userId: u.id }, tx);
      return u;
    });
    return this.createSession(user.id, meta);
  }

  async login(input: LoginInput, meta: { ip?: string; userAgent?: string }) {
    const env = loadEnv();
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (!user || !user.passwordHash || user.deletedAt) {
      await burnPasswordTime(input.password);
      throw new UnauthorizedException(LOGIN_FAILED);
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      throw new HttpException({ message: `Tài khoản tạm khóa do nhập sai mật khẩu nhiều lần – thử lại sau ${mins} phút hoặc nhờ quản trị viên đặt lại mật khẩu`, code: 'ACCOUNT_LOCKED' }, HttpStatus.TOO_MANY_REQUESTS);
    }
    const ok = await verifyPassword(input.password, user.passwordHash);
    if (!ok) {
      const fails = user.failedLoginCount + 1;
      const lock = fails >= env.LOGIN_MAX_ATTEMPTS;
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: lock ? 0 : fails, lockedUntil: lock ? new Date(Date.now() + env.LOGIN_LOCK_MINUTES * 60000) : undefined },
      });
      await this.audit.log({ entityType: 'user', entityId: user.id, action: lock ? 'LOGIN_LOCKED' : 'LOGIN_FAILED', after: { ip: meta.ip ?? null }, userId: null });
      throw new UnauthorizedException(LOGIN_FAILED);
    }
    if (!user.isActive) throw new UnauthorizedException('Tài khoản đã ngừng hoạt động – liên hệ quản trị viên');
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
    await this.audit.log({ entityType: 'user', entityId: user.id, action: 'LOGIN', after: { ip: meta.ip ?? null }, userId: user.id });
    return this.createSession(user.id, meta);
  }

  private async createSession(userId: string, meta: { ip?: string; userAgent?: string }) {
    const env = loadEnv();
    const token = randomBytes(32).toString('base64url');
    await this.prisma.userSession.create({
      data: {
        userId, tokenHash: sha256(token), ip: meta.ip?.slice(0, 64) ?? null, userAgent: meta.userAgent?.slice(0, 300) ?? null,
        expiresAt: new Date(Date.now() + env.SESSION_IDLE_HOURS * 3600_000),
      },
    });
    return { token, maxAgeSec: Math.round(env.SESSION_MAX_DAYS * 86400) };
  }

  /** Mã phiên trong cookie → người dùng (null nếu không hợp lệ/hết hạn/bị thu hồi/tài khoản ngừng). */
  async resolve(token: string | undefined): Promise<RequestUser | null> {
    if (!token || token.length > 200) return null;
    const env = loadEnv();
    const s = await this.prisma.userSession.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { include: userInclude } } });
    if (!s || s.revokedAt) return null;
    const now = Date.now();
    if (s.expiresAt.getTime() <= now || s.createdAt.getTime() + env.SESSION_MAX_DAYS * 86400_000 <= now) return null;
    const u = s.user;
    if (!u.isActive || u.deletedAt || !u.passwordHash) return null;
    if (now - s.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
      await this.prisma.userSession.update({ where: { id: s.id }, data: { lastSeenAt: new Date(now), expiresAt: new Date(now + env.SESSION_IDLE_HOURS * 3600_000) } }).catch(() => undefined);
    }
    const perms = new Set<PermissionCode>();
    for (const ur of u.roles) for (const rp of ur.role.permissions) if ((PERMISSIONS as string[]).includes(rp.permission.code)) perms.add(rp.permission.code as PermissionCode);
    return {
      id: u.id, email: u.email, fullName: u.fullName, sessionId: s.id, mustChangePassword: u.mustChangePassword,
      roles: u.roles.map((r) => ({ code: r.role.code, name: r.role.name })), permissions: perms,
    };
  }

  me(u: RequestUser): AuthMe {
    return { id: u.id, email: u.email, fullName: u.fullName, roles: u.roles, permissions: [...u.permissions].sort(), mustChangePassword: u.mustChangePassword };
  }

  async logout(u: RequestUser) {
    await this.prisma.userSession.updateMany({ where: { id: u.sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.log({ entityType: 'user', entityId: u.id, action: 'LOGOUT', userId: u.id });
  }

  /** Đổi mật khẩu của chính mình – thu hồi mọi phiên khác. */
  async changePassword(u: RequestUser, input: ChangePasswordInput) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    if (!(await verifyPassword(input.currentPassword, user.passwordHash))) throw new BadRequestException('Mật khẩu hiện tại không đúng');
    const hash = await hashPassword(input.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: u.id }, data: { passwordHash: hash, passwordChangedAt: new Date(), mustChangePassword: false } });
      await tx.userSession.updateMany({ where: { userId: u.id, revokedAt: null, id: { not: u.sessionId } }, data: { revokedAt: new Date() } });
      await this.audit.log({ entityType: 'user', entityId: u.id, action: 'CHANGE_PASSWORD', userId: u.id }, tx);
    });
    return { ok: true };
  }

  assertNotSelf(u: RequestUser, targetId: string, msg: string) {
    if (u.id === targetId) throw new ForbiddenException(msg);
  }
}
