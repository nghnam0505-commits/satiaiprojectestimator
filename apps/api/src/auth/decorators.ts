import { SetMetadata } from '@nestjs/common';
import type { PermissionCode } from '@sati/shared-types';

export const PUBLIC_KEY = 'sati:public';
export const PERM_KEY = 'sati:perm';
export const ALLOW_PW_CHANGE_KEY = 'sati:allowPwChange';

/** Không cần đăng nhập (đăng nhập, kiểm tra hệ thống). */
export const Public = () => SetMetadata(PUBLIC_KEY, true);

/** Được gọi cả khi người dùng còn phải đổi mật khẩu tạm. */
export const AllowDuringPasswordChange = () => SetMetadata(ALLOW_PW_CHANGE_KEY, true);

type Perms = PermissionCode | PermissionCode[];
export interface PermMeta { read: PermissionCode[]; write: PermissionCode[] }

/**
 * Quyền cần có. Đặt ở class: `@Perm('boq.read', 'boq.write')` – GET dùng quyền đọc, phương thức khác dùng quyền ghi.
 * Đặt ở method để ghi đè: `@Perm('boq.approve')` (một tham số = áp dụng cho mọi phương thức HTTP).
 * Mảng = phải có TẤT CẢ quyền trong mảng.
 */
export const Perm = (read: Perms, write?: Perms) => {
  const r = Array.isArray(read) ? read : [read];
  const w = write === undefined ? r : Array.isArray(write) ? write : [write];
  return SetMetadata(PERM_KEY, { read: r, write: w } satisfies PermMeta);
};

/** Chỉ cần đăng nhập, không cần quyền riêng (vd. thông tin của chính mình). */
export const AuthOnly = () => SetMetadata(PERM_KEY, 'AUTH_ONLY');
