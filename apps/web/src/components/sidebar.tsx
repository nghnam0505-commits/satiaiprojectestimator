'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NAV } from '@/lib/modules';
import { cn } from '@/lib/utils';

export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-navy text-navy-100">
      <div className="border-b border-white/10 px-5 py-4">
        <div className="text-sm font-bold tracking-wide text-white">SATI AI</div>
        <div className="text-xs text-navy-100/70">Project Estimator</div>
      </div>
      <nav className="flex-1 overflow-y-auto py-2">
        {NAV.map((item) => {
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
              {!item.ready && 'sprint' in item && <span className="rounded bg-white/10 px-1.5 text-[10px]">S{item.sprint}</span>}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-white/10 px-5 py-3 text-[11px] text-navy-100/60">Công ty Cổ phần SatiGroup · Phase 1</div>
    </aside>
  );
}
