/**
 * Client gọi backend. Frontend KHÔNG chứa khóa bí mật; chỉ biết URL API công khai.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

/** Đường dẫn con khi chạy chung domain với hệ thống khác (VD: /du-toan). Rỗng = chạy ở gốc. */
export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, '');

/** Thêm BASE_PATH cho điều hướng toàn trang (window.location); <Link>/router đã tự thêm. */
export function withBase(path: string) {
  return `${BASE_PATH}${path}`;
}

/** Đường dẫn trang hiện tại, đã bỏ BASE_PATH (để so sánh với route nội bộ). */
export function currentPath() {
  const p = window.location.pathname;
  if (BASE_PATH && (p === BASE_PATH || p.startsWith(`${BASE_PATH}/`))) return p.slice(BASE_PATH.length) || '/';
  return p;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public errors?: { field: string; message: string }[],
    /** Toàn bộ nội dung lỗi (VD: code CONFIDENTIAL_CONFIRM_REQUIRED) */
    public body?: Record<string, unknown> | null,
  ) {
    super(message);
  }
}

/** Trang không cần đăng nhập */
export const PUBLIC_PATHS = ['/login'];

function redirectOnAuthError(status: number, body: Record<string, unknown> | null) {
  if (typeof window === 'undefined') return;
  const here = currentPath();
  if (status === 401 && !PUBLIC_PATHS.includes(here)) {
    window.location.assign(withBase(`/login?next=${encodeURIComponent(here + window.location.search)}`));
  } else if (status === 403 && body?.code === 'PASSWORD_CHANGE_REQUIRED' && here !== '/account') {
    window.location.assign(withBase('/account?required=1'));
  }
}

async function handle<T>(res: Response): Promise<T> {
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    redirectOnAuthError(res.status, body);
    throw new ApiError(res.status, body?.message ?? `Lỗi ${res.status}`, body?.errors, body);
  }
  return body as T;
}

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      credentials: 'include', // cookie phiên đăng nhập (HttpOnly) – Sprint 9
      ...rest,
      headers: json !== undefined ? { 'Content-Type': 'application/json', ...rest.headers } : rest.headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError(0, 'Không kết nối được máy chủ API. Kiểm tra backend đã chạy chưa.');
  }
  return handle<T>(res);
}

export function qs(params: Record<string, string | number | boolean | undefined | null>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}
