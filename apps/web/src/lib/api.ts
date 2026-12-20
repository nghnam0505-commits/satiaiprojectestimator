/**
 * Client gọi backend. Frontend KHÔNG chứa khóa bí mật; chỉ biết URL API công khai.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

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
  const here = window.location.pathname;
  if (status === 401 && !PUBLIC_PATHS.includes(here)) {
    window.location.assign(`/login?next=${encodeURIComponent(here + window.location.search)}`);
  } else if (status === 403 && body?.code === 'PASSWORD_CHANGE_REQUIRED' && here !== '/account') {
    window.location.assign('/account?required=1');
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
