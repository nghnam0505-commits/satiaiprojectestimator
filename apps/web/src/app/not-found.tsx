import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="p-10 text-center">
      <h1 className="text-lg font-semibold text-navy">Không tìm thấy trang</h1>
      <Link href="/" className="mt-2 inline-block text-sm text-accent hover:underline">Về trang Tổng quan</Link>
    </div>
  );
}
