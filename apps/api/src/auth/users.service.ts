import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { UserCreateInput, UserUpdateInput } from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';
import { hashPassword } from './password';

const select = {
  id: true, email: true, fullName: true, isActive: true, lastLoginAt: true, lockedUntil: true, mustChangePassword: true, createdAt: true,
  passwordHash: true, roles: { select: { role: { select: { code: true, name: true } } } },
} as const;

const view = <T extends { passwordHash: string | null; roles: { role: { code: string; name: string } }[] }>({ passwordHash, roles, ...u }: T) => ({ ...u, hasPassword: !!passwordHash, roles: roles.map((r) => r.role) });

/** Quản lý người dùng (quyền user.manage). Không bao giờ trả mật khẩu/hash. */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly currentUser: CurrentUserService) {}

  async roles() {
    const rs = await this.prisma.role.findMany({ orderBy: { createdAt: 'asc' }, include: { permissions: { include: { permission: true } } } });
    return rs.map((r) => ({ code: r.code, name: r.name, permissions: r.permissions.map((p) => p.permission.code).sort() }));
  }

  async list() {
    const rows = await this.prisma.user.findMany({ where: { deletedAt: null }, orderBy: { createdAt: 'asc' }, select });
    return rows.map(view);
  }

  async create(input: UserCreateInput) {
    if (await this.prisma.user.findUnique({ where: { email: input.email } })) throw new ConflictException('Email đã có tài khoản');
    const roleIds = await this.roleIds(input.roleCodes);
    const by = await this.currentUser.getId();
    const hash = await hashPassword(input.password);
    const u = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: { email: input.email, fullName: input.fullName, passwordHash: hash, mustChangePassword: true, passwordChangedAt: new Date(), roles: { create: roleIds.map((roleId) => ({ roleId })) } },
        select,
      });
      await this.audit.log({ entityType: 'user', entityId: u.id, action: 'CREATE', after: { email: u.email, fullName: u.fullName, roles: input.roleCodes }, userId: by }, tx);
      return u;
    });
    return view(u);
  }

  async update(id: string, input: UserUpdateInput) {
    const before = await this.get(id);
    const by = await this.currentUser.getId();
    if (by === id && (input.isActive === false || (input.roleCodes && !input.roleCodes.includes('ADMIN') && before.roles.some((r) => r.code === 'ADMIN')))) {
      throw new ForbiddenException('Không tự ngừng tài khoản hoặc tự bỏ quyền quản trị của chính mình');
    }
    const roleIds = input.roleCodes ? await this.roleIds(input.roleCodes) : null;
    const u = await this.prisma.$transaction(async (tx) => {
      if (roleIds) {
        await tx.userRole.deleteMany({ where: { userId: id } });
        await tx.userRole.createMany({ data: roleIds.map((roleId) => ({ userId: id, roleId })) });
      }
      const u = await tx.user.update({ where: { id }, data: { fullName: input.fullName, isActive: input.isActive }, select });
      if (input.isActive === false || roleIds) await tx.userSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.assertAdminLeft(tx);
      await this.audit.log({ entityType: 'user', entityId: id, action: 'UPDATE', before: { fullName: before.fullName, isActive: before.isActive, roles: before.roles.map((r) => r.code) }, after: input, userId: by }, tx);
      return u;
    });
    return view(u);
  }

  /** Đặt mật khẩu tạm (người dùng quên mật khẩu / bị khóa) – thu hồi mọi phiên, buộc đổi khi đăng nhập. */
  async resetPassword(id: string, password: string) {
    await this.get(id);
    const by = await this.currentUser.getId();
    if (by === id) throw new BadRequestException('Đổi mật khẩu của chính mình ở mục “Đổi mật khẩu”');
    const hash = await hashPassword(password);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { passwordHash: hash, mustChangePassword: true, failedLoginCount: 0, lockedUntil: null, passwordChangedAt: new Date() } });
      await tx.userSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log({ entityType: 'user', entityId: id, action: 'RESET_PASSWORD', userId: by }, tx);
    });
    return { ok: true };
  }

  private async get(id: string) {
    const u = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, select });
    if (!u) throw new NotFoundException('Không tìm thấy người dùng');
    return view(u);
  }

  private async roleIds(codes: string[]) {
    const roles = await this.prisma.role.findMany({ where: { code: { in: codes } } });
    const missing = codes.filter((c) => !roles.some((r) => r.code === c));
    if (missing.length) throw new BadRequestException(`Vai trò không tồn tại: ${missing.join(', ')}`);
    return roles.map((r) => r.id);
  }

  /** Luôn còn ít nhất một quản trị viên đang hoạt động có mật khẩu */
  private async assertAdminLeft(tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0]) {
    const n = await tx.user.count({ where: { isActive: true, deletedAt: null, passwordHash: { not: null }, roles: { some: { role: { code: 'ADMIN' } } } } });
    if (n === 0) throw new BadRequestException('Phải còn ít nhất một quản trị viên đang hoạt động');
  }
}
