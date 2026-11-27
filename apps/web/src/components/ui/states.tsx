import { AlertTriangle, Loader2 } from 'lucide-react';
import { ApiError } from '@/lib/api';

export function Loading({ text = 'Đang tải dữ liệu...' }: { text?: string }) {
  return (
    <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin" /> {text}
    </div>
  );
}

export function ErrorBox({ error, className }: { error: unknown; className?: string }) {
  const msg = error instanceof Error ? error.message : 'Đã xảy ra lỗi';
  const errors = error instanceof ApiError ? error.errors : undefined;
  return (
    <div className={`flex gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 ${className ?? ''}`} role="alert">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p>{msg}</p>
        {errors && (
          <ul className="mt-1 list-disc pl-4 text-xs">
            {errors.map((e) => (
              <li key={e.field + e.message}>{e.message}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="p-8 text-center text-sm text-slate-500">{children}</div>;
}
