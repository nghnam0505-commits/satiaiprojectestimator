'use client';
import { usePathname } from 'next/navigation';
import { PUBLIC_PATHS } from '@/lib/api';
import { AuthProvider, useMeQuery } from '@/lib/auth';
import { Sidebar } from './sidebar';
import { ErrorBox, Loading } from './ui/states';

/** Trang đăng nhập hiển thị riêng; các trang khác cần đăng nhập (API trả 401 → tự chuyển về /login). */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isPublic = PUBLIC_PATHS.includes(pathname);
  const me = useMeQuery(!isPublic);
  if (isPublic) return <main className="min-h-screen bg-slate-50">{children}</main>;
  if (me.error) return <div className="flex min-h-screen items-center justify-center p-6"><ErrorBox error={me.error} /></div>;
  if (!me.data) return <div className="flex min-h-screen items-center justify-center"><Loading /></div>;
  return (
    <AuthProvider value={me.data}>
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="min-w-0 flex-1 px-8 py-6">{children}</main>
      </div>
    </AuthProvider>
  );
}
