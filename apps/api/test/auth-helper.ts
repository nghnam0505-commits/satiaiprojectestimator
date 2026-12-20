import request from 'supertest';

/** Mật khẩu quản trị viên trong database KIỂM THỬ (global-setup đặt). */
export const TEST_ADMIN_PASSWORD = 'MatKhauKiemThu2026';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
/** supertest kèm cookie phiên của quản trị viên kiểm thử (global-setup tạo sẵn). */
export function authed(server: Parameters<typeof request>[0], cookie = process.env.SATI_TEST_COOKIE ?? '') {
  const r = request(server);
  const wrap = (m: Method) => (url: string) => r[m](url).set('Cookie', cookie);
  return { get: wrap('get'), post: wrap('post'), put: wrap('put'), patch: wrap('patch'), delete: wrap('delete') };
}
