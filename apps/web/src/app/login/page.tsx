'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { LogIn, ShieldCheck } from 'lucide-react';
import { loginSchema, setupSchema, PASSWORD_MIN } from '@sati/shared-types';
import { api, ApiError, withBase } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { ErrorBox, Loading } from '@/components/ui/states';

/** Chỉ cho phép quay về đường dẫn nội bộ (tránh chuyển hướng ra trang ngoài). */
function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/login') ? next : '/';
}

function fieldErrors(issues: { path: (string | number)[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0])] ??= i.message;
  return out;
}

function LoginInner() {
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const status = useQuery({ queryKey: ['auth', 'status'], queryFn: () => api<{ setupRequired: boolean }>('/auth/status'), retry: false });
  const [form, setForm] = useState({ fullName: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const setup = status.data?.setupRequired === true;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = setup ? setupSchema.safeParse(form) : loginSchema.safeParse(form);
    const errs = parsed.success ? {} : fieldErrors(parsed.error.issues);
    if (setup && form.password !== form.confirm) errs.confirm = 'Mật khẩu nhập lại không khớp';
    setErrors(errs);
    if (!parsed.success || Object.keys(errs).length) return;
    setBusy(true);
    try {
      await api(setup ? '/auth/setup' : '/auth/login', { method: 'POST', json: parsed.data });
      window.location.assign(withBase(next)); // tải lại toàn trang để xóa dữ liệu phiên trước
    } catch (err) {
      setError(err);
      if (err instanceof ApiError && err.status === 409) void status.refetch();
    } finally {
      setBusy(false);
    }
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardContent className="space-y-4 p-6">
          <div className="text-center">
            <div className="text-lg font-semibold text-navy">SATI AI Project Estimator</div>
            <div className="text-xs text-slate-500">Công ty Cổ phần SatiGroup</div>
          </div>
          {status.isLoading && <Loading text="Đang kiểm tra..." />}
          {status.error && <ErrorBox error={status.error} />}
          {status.data && (
            <form onSubmit={submit} className="space-y-3" noValidate>
              {setup ? (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  <div className="mb-1 flex items-center gap-1 font-semibold"><ShieldCheck className="h-4 w-4" /> Thiết lập lần đầu</div>
                  Hệ thống chưa có tài khoản nào có mật khẩu. Tạo tài khoản <b>Quản trị hệ thống</b> đầu tiên. Bước này chỉ làm được một lần.
                </div>
              ) : (
                <h1 className="text-center text-base font-semibold text-navy">Đăng nhập</h1>
              )}
              {setup && (
                <Field label="Họ và tên" error={errors.fullName}>
                  <Input name="fullName" autoComplete="name" value={form.fullName} onChange={set('fullName')} />
                </Field>
              )}
              <Field label="Email" error={errors.email}>
                <Input name="email" type="email" autoComplete="username" value={form.email} onChange={set('email')} autoFocus={!setup} />
              </Field>
              <Field label="Mật khẩu" error={errors.password} hint={setup ? `Tối thiểu ${PASSWORD_MIN} ký tự, có cả chữ và số` : undefined}>
                <Input name="password" type="password" autoComplete={setup ? 'new-password' : 'current-password'} value={form.password} onChange={set('password')} />
              </Field>
              {setup && (
                <Field label="Nhập lại mật khẩu" error={errors.confirm}>
                  <Input name="confirm" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />
                </Field>
              )}
              {error != null && <ErrorBox error={error} />}
              <Button type="submit" className="w-full" disabled={busy}>
                <LogIn className="h-4 w-4" /> {busy ? 'Đang xử lý...' : setup ? 'Tạo tài khoản quản trị' : 'Đăng nhập'}
              </Button>
              {!setup && <p className="text-center text-xs text-slate-400">Quên mật khẩu? Liên hệ quản trị hệ thống để đặt lại.</p>}
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<Loading />}>
      <LoginInner />
    </Suspense>
  );
}
