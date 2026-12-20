'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { KeyRound } from 'lucide-react';
import { changePasswordSchema, PASSWORD_MIN } from '@sati/shared-types';
import { api, withBase } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { ErrorBox, Loading } from '@/components/ui/states';
import { Badge } from '@/components/ui/badge';

function AccountInner() {
  const me = useMe();
  const required = useSearchParams().get('required') === '1' || !!me?.mustChangePassword;
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setDone(false);
    const parsed = changePasswordSchema.safeParse(form);
    const errs: Record<string, string> = {};
    if (!parsed.success) for (const i of parsed.error.issues) errs[String(i.path[0])] ??= i.message;
    if (form.newPassword !== form.confirm) errs.confirm = 'Mật khẩu nhập lại không khớp';
    setErrors(errs);
    if (!parsed.success || Object.keys(errs).length) return;
    setBusy(true);
    try {
      await api('/auth/password', { method: 'POST', json: parsed.data });
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
      setDone(true);
      if (required) window.location.assign(withBase('/'));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="max-w-xl space-y-5">
      <PageHeader title="Tài khoản của tôi" description="Thông tin đăng nhập và đổi mật khẩu." />
      {required && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" role="alert">
          Bạn đang dùng mật khẩu tạm do quản trị viên cấp. Hãy đặt mật khẩu mới trước khi tiếp tục sử dụng hệ thống.
        </div>
      )}
      {me && (
        <Card>
          <CardContent className="space-y-1 text-sm">
            <div><span className="text-slate-500">Họ tên:</span> {me.fullName}</div>
            <div><span className="text-slate-500">Email:</span> {me.email}</div>
            <div className="flex flex-wrap items-center gap-1"><span className="text-slate-500">Vai trò:</span> {me.roles.map((r) => <Badge key={r.code} tone="navy">{r.name}</Badge>)}</div>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader><CardTitle>Đổi mật khẩu</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-3" noValidate>
            <Field label="Mật khẩu hiện tại" error={errors.currentPassword}>
              <Input name="currentPassword" type="password" autoComplete="current-password" value={form.currentPassword} onChange={set('currentPassword')} />
            </Field>
            <Field label="Mật khẩu mới" error={errors.newPassword} hint={`Tối thiểu ${PASSWORD_MIN} ký tự, có cả chữ và số`}>
              <Input name="newPassword" type="password" autoComplete="new-password" value={form.newPassword} onChange={set('newPassword')} />
            </Field>
            <Field label="Nhập lại mật khẩu mới" error={errors.confirm}>
              <Input name="confirm" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />
            </Field>
            {error != null && <ErrorBox error={error} />}
            {done && <p className="text-sm text-emerald-700" role="status">Đã đổi mật khẩu. Các phiên đăng nhập khác của bạn đã bị đăng xuất.</p>}
            <Button type="submit" disabled={busy}><KeyRound className="h-4 w-4" /> {busy ? 'Đang lưu...' : 'Đổi mật khẩu'}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<Loading />}>
      <AccountInner />
    </Suspense>
  );
}
