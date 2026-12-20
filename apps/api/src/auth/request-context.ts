import { AsyncLocalStorage } from 'node:async_hooks';
import type { PermissionCode } from '@sati/shared-types';

export interface RequestUser {
  id: string;
  email: string;
  fullName: string;
  sessionId: string;
  mustChangePassword: boolean;
  roles: { code: string; name: string }[];
  permissions: Set<PermissionCode>;
}

/** Ngữ cảnh theo từng request (người dùng đã đăng nhập). Dùng cho CurrentUserService và nhật ký. */
export interface RequestStore { user?: RequestUser }
export const requestContext = new AsyncLocalStorage<RequestStore>();
