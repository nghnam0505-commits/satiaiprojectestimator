'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { KeyRound, LogOut } from 'lucide-react';
import { hasPermission } from '@sati/shared-types';
import { api, withBase } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { NAV } from '@/lib/modules';
import { cn } from '@/lib/utils';

export function Sidebar() {
  const pathname = usePathname();
  const me = useMe();
  const logout = async () => {
    await api('/auth/logout', { method: 'POST', json: {} }).catch(() => undefined);
    window.location.assign(withBase('/login'));
  };
  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-navy text-navy-100">
      <div className="border-b border-white/10 px-5 py-4">
        <div className="text-sm font-bold tracking-wide text-white">SATI AI</div>
        <div className="text-xs text-navy-100/70">Project Estimator</div>
      </div>
      <nav className="flex-1 overflow-y-auto py-2">
        {NAV.filter((item) => !item.perm || hasPermission(me, item.perm)).map((item) => {
          const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'mx-2 flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
                active ? 'bg-accent text-white' : 'hover:bg-white/10',
                !item.ready && !active && 'text-navy-100/50',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1 truncate">{item.label}</span>
              {!item.ready && item.sprint && <span className="rounded bg-white/10 px-1.5 text-[10px]">S{item.sprint}</span>}
            </Link>
          );
        })}
      </nav>
      {me && (
        <div className="border-t border-white/10 px-4 py-3 text-xs" data-testid="current-user">
          <div className="truncate font-medium text-white" title={me.email}>{me.fullName}</div>
          <div className="truncate text-[11px] text-navy-100/70">{me.roles.map((r) => r.name).join(', ')}</div>
          <div className="mt-2 flex gap-3">
            <Link href="/account" className="flex items-center gap-1 hover:text-white"><KeyRound className="h-3.5 w-3.5" /> Đổi mật khẩu</Link>
            <button type="button" onClick={logout} className="flex items-center gap-1 hover:text-white"><LogOut className="h-3.5 w-3.5" /> Đăng xuất</button>
          </div>
        </div>
      )}
      <div className="border-t border-white/10 px-5 py-2 text-[11px] text-navy-100/60">Công ty Cổ phần SatiGroup · Phase 1</div>
    </aside>
  );
}
