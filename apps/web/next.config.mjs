/** @type {import('next').NextConfig} */
// Chạy dưới đường dẫn con (VD: /du-toan khi gộp vào pms.satigroup.vn). Để trống = chạy ở gốc như cũ.
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, '');

const nextConfig = {
  basePath,
  output: 'standalone',
  transpilePackages: ['@sati/shared-types'],
  poweredByHeader: false,
};
export default nextConfig;
