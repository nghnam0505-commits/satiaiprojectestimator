/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  transpilePackages: ['@sati/shared-types'],
  poweredByHeader: false,
};
export default nextConfig;
