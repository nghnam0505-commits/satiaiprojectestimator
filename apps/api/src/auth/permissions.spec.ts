import 'reflect-metadata';
import { readdirSync } from 'node:fs';
import * as path from 'node:path';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { PERMISSIONS, SYSTEM_ROLES } from '@sati/shared-types';
import { PERM_KEY, PUBLIC_KEY, type PermMeta } from './decorators';
import { hashPassword, verifyPassword } from './password';

/** Mọi route của mọi controller phải khai báo quyền (@Perm/@AuthOnly) hoặc @Public – không có route “quên” kiểm tra quyền. */
function controllerFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? controllerFiles(path.join(dir, e.name)) : e.name.endsWith('.controller.ts') ? [path.join(dir, e.name)] : [],
  );
}

describe('phân quyền', () => {
  const src = path.resolve(__dirname, '..');
  const controllers = controllerFiles(src).flatMap((f) =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Object.values(require(f) as Record<string, unknown>).filter((v): v is new (...a: never[]) => unknown => typeof v === 'function' && Reflect.hasMetadata(PATH_METADATA, v)),
  );

  it('tìm thấy các controller', () => {
    expect(controllers.length).toBeGreaterThanOrEqual(20);
  });

  it('mọi route đều khai báo quyền hoặc công khai; mã quyền hợp lệ', () => {
    const missing: string[] = [];
    const publicRoutes: string[] = [];
    for (const c of controllers) {
      const proto = c.prototype as Record<string, unknown>;
      for (const name of Object.getOwnPropertyNames(proto)) {
        const fn = proto[name];
        if (name === 'constructor' || typeof fn !== 'function' || Reflect.getMetadata(METHOD_METADATA, fn) === undefined) continue;
        const isPublic = Reflect.getMetadata(PUBLIC_KEY, fn) ?? Reflect.getMetadata(PUBLIC_KEY, c);
        const meta = (Reflect.getMetadata(PERM_KEY, fn) ?? Reflect.getMetadata(PERM_KEY, c)) as PermMeta | 'AUTH_ONLY' | undefined;
        if (isPublic) publicRoutes.push(`${c.name}.${name}`);
        else if (!meta) missing.push(`${c.name}.${name}`);
        else if (meta !== 'AUTH_ONLY') for (const p of [...meta.read, ...meta.write]) expect(PERMISSIONS).toContain(p);
      }
    }
    expect(missing).toEqual([]);
    expect(publicRoutes.sort()).toEqual(['AuthController.login', 'AuthController.setup', 'AuthController.status', 'HealthController.check'].sort());
  });

  it('vai trò hệ thống: ADMIN đủ quyền, Chỉ xem không sửa/không thấy giá vốn', () => {
    const admin = SYSTEM_ROLES.find((r) => r.code === 'ADMIN')!;
    expect(admin.permissions).toEqual(PERMISSIONS);
    const viewer = SYSTEM_ROLES.find((r) => r.code === 'VIEWER')!;
    expect(viewer.permissions.some((p) => /\.(write|delete|approve|issue|manage|configure|confirm|run)$/.test(p))).toBe(false);
    expect(viewer.permissions).not.toContain('cost.read');
    expect(viewer.permissions).not.toContain('boq.read');
  });
});

describe('mật khẩu', () => {
  it('băm scrypt có muối, kiểm tra đúng/sai', async () => {
    const a = await hashPassword('MatKhau123abc');
    const b = await hashPassword('MatKhau123abc');
    expect(a).toMatch(/^scrypt\$32768\$8\$1\$/);
    expect(a).not.toBe(b);
    expect(a).not.toContain('MatKhau123abc');
    expect(await verifyPassword('MatKhau123abc', a)).toBe(true);
    expect(await verifyPassword('MatKhau123abd', a)).toBe(false);
    expect(await verifyPassword('x', null)).toBe(false);
    expect(await verifyPassword('x', 'plain-text')).toBe(false);
  });
});
