'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Pencil, UserPlus } from 'lucide-react';
import { PASSWORD_MIN, PERMISSION_LABELS, PERMISSIONS, resetPasswordSchema, userCreateSchema, userUpdateSchema, type PermissionCode } from '@sati/shared-types';
import { api } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { Table, Td, Th } from '@/components/ui/table';

interface Role { code: string; name: string; permissions: PermissionCode[] }
interface UserRow {
  id: string; email: string; fullName: string; isActive: boolean; hasPassword: boolean; mustChangePassword: boolean;
  lastLoginAt: string | null; lockedUntil: string | null; createdAt: string; roles: { code: string; name: string }[];
}

function issuesToErrors(issues: { path: (string | number)[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0] ?? '_')] ??= i.message;
  return out;
}

function RoleChecks({ roles, value, onChange }: { roles: Role[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1">
      {roles.map((r) => (
        <label key={r.code} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={value.includes(r.code)} onChange={(e) => onChange(e.target.checked ? [...value, r.code] : value.filter((c) => c !== r.code))} />
          {r.name}
        </label>
      ))}
    </div>
  );
}

function CreateUserDialog({ roles, onClose }: { roles: Role[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ fullName: '', email: '', password: '', roleCodes: [] as string[] });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const m = useMutation({
    mutationFn: (body: unknown) => api('/users', { method: 'POST', json: body }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['users'] }); onClose(); },
  });
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const p = userCreateSchema.safeParse(f);
    setErrors(p.success ? {} : issuesToErrors(p.error.issues));
    if (p.success) m.mutate(p.data);
  }
  return (
    <Dialog open onClose={onClose} title="Thêm người dùng">
      <form onSubmit={submit} className="space-y-3" noValidate>
        <Field label="Họ và tên" error={errors.fullName}><Input name="fullName" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <Field label="Email đăng nhập" error={errors.email}><Input name="email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Mật khẩu tạm" error={errors.password} hint={`Tối thiểu ${PASSWORD_MIN} ký tự, có chữ và số. Người dùng phải đổi ở lần đăng nhập đầu.`}>
          <Input name="password" type="text" autoComplete="off" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </Field>
        <Field label="Vai trò" error={errors.roleCodes}><RoleChecks roles={roles} value={f.roleCodes} onChange={(roleCodes) => setF({ ...f, roleCodes })} /></Field>
        {m.error && <ErrorBox error={m.error} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={m.isPending}>Tạo tài khoản</Button></div>
      </form>
    </Dialog>
  );
}

function EditUserDialog({ user, roles, onClose }: { user: UserRow; roles: Role[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ fullName: user.fullName, roleCodes: user.roles.map((r) => r.code), isActive: user.isActive });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const m = useMutation({
    mutationFn: (body: unknown) => api(`/users/${user.id}`, { method: 'PUT', json: body }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['users'] }); onClose(); },
  });
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const p = userUpdateSchema.safeParse(f);
    setErrors(p.success ? {} : issuesToErrors(p.error.issues));
    if (p.success) m.mutate(p.data);
  }
  return (
    <Dialog open onClose={onClose} title={`Sửa người dùng: ${user.email}`}>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <Field label="Họ và tên" error={errors.fullName}><Input name="fullName" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <Field label="Vai trò" error={errors.roleCodes}><RoleChecks roles={roles} value={f.roleCodes} onChange={(roleCodes) => setF({ ...f, roleCodes })} /></Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isActive" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> Đang hoạt động
        </label>
        <p className="text-xs text-slate-500">Khi đổi vai trò hoặc ngừng tài khoản, người dùng bị đăng xuất khỏi mọi thiết bị.</p>
        {m.error && <ErrorBox error={m.error} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={m.isPending}>Lưu</Button></div>
      </form>
    </Dialog>
  );
}

function ResetPasswordDialog({ user, onClose }: { user: UserRow; onClose: () => void }) {
  const qc = useQueryClient();
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string>();
  const m = useMutation({
    mutationFn: (body: unknown) => api(`/users/${user.id}/reset-password`, { method: 'POST', json: body }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['users'] }); onClose(); },
  });
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const p = resetPasswordSchema.safeParse({ password });
    setErr(p.success ? undefined : p.error.issues[0]?.message);
    if (p.success) m.mutate(p.data);
  }
  return (
    <Dialog open onClose={onClose} title={`Đặt lại mật khẩu: ${user.email}`}>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <p className="text-sm text-slate-600">Đặt mật khẩu tạm mới, mở khóa tài khoản và đăng xuất người dùng khỏi mọi thiết bị. Người dùng phải đổi mật khẩu khi đăng nhập lại.</p>
        <Field label="Mật khẩu tạm mới" error={err} hint={`Tối thiểu ${PASSWORD_MIN} ký tự, có chữ và số`}>
          <Input name="password" type="text" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {m.error && <ErrorBox error={m.error} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={m.isPending}>Đặt lại</Button></div>
      </form>
    </Dialog>
  );
}

function userState(u: UserRow) {
  if (!u.isActive) return <Badge tone="slate">Ngừng hoạt động</Badge>;
  if (u.lockedUntil && new Date(u.lockedUntil) > new Date()) return <Badge tone="red">Tạm khóa đến {formatDateTime(u.lockedUntil)}</Badge>;
  if (!u.hasPassword) return <Badge tone="amber">Chưa có mật khẩu</Badge>;
  if (u.mustChangePassword) return <Badge tone="amber">Chờ đổi mật khẩu tạm</Badge>;
  return <Badge tone="green">Hoạt động</Badge>;
}

export default function UsersPage() {
  const me = useMe();
  const users = useQuery({ queryKey: ['users'], queryFn: () => api<UserRow[]>('/users') });
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<Role[]>('/roles') });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [resetting, setResetting] = useState<UserRow | null>(null);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Người dùng & phân quyền"
        description="Tạo tài khoản, gán vai trò, đặt lại mật khẩu. Quyền được kiểm tra ở máy chủ cho mọi thao tác."
        actions={roles.data && <Button onClick={() => setCreating(true)}><UserPlus className="h-4 w-4" /> Thêm người dùng</Button>}
      />
      <Card>
        <CardHeader><CardTitle>Danh sách người dùng</CardTitle></CardHeader>
        {users.isLoading && <Loading />}
        {users.error && <ErrorBox error={users.error} className="m-4" />}
        {users.data && users.data.length === 0 && <Empty>Chưa có người dùng.</Empty>}
        {users.data && users.data.length > 0 && (
          <Table>
            <thead><tr><Th>Họ tên</Th><Th>Email</Th><Th>Vai trò</Th><Th>Trạng thái</Th><Th>Đăng nhập gần nhất</Th><Th /></tr></thead>
            <tbody>
              {users.data.map((u) => (
                <tr key={u.id} data-email={u.email}>
                  <Td className="font-medium">{u.fullName}{u.id === me?.id && <span className="ml-1 text-xs text-slate-400">(bạn)</span>}</Td>
                  <Td>{u.email}</Td>
                  <Td><div className="flex flex-wrap gap-1">{u.roles.map((r) => <Badge key={r.code} tone="navy">{r.name}</Badge>)}</div></Td>
                  <Td>{userState(u)}</Td>
                  <Td className="text-xs text-slate-500">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : '—'}</Td>
                  <Td className="whitespace-nowrap text-right">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(u)} disabled={!roles.data} aria-label={`Sửa ${u.email}`}><Pencil className="h-3.5 w-3.5" /> Sửa</Button>
                    {u.id !== me?.id && <Button size="sm" variant="ghost" onClick={() => setResetting(u)} aria-label={`Đặt lại mật khẩu ${u.email}`}><KeyRound className="h-3.5 w-3.5" /> Đặt lại mật khẩu</Button>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader><CardTitle>Ma trận quyền theo vai trò</CardTitle></CardHeader>
        {roles.isLoading && <Loading />}
        {roles.error && <ErrorBox error={roles.error} className="m-4" />}
        {roles.data && (
          <Table>
            <thead><tr><Th>Quyền</Th>{roles.data.map((r) => <Th key={r.code} className="text-center">{r.name}</Th>)}</tr></thead>
            <tbody>
              {PERMISSIONS.map((p) => (
                <tr key={p}>
                  <Td><div>{PERMISSION_LABELS[p]}</div><div className="font-mono text-[10px] text-slate-400">{p}</div></Td>
                  {roles.data.map((r) => <Td key={r.code} className="text-center">{r.permissions.includes(p) ? '✓' : ''}</Td>)}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <CardContent className="text-xs text-slate-500">Vai trò hệ thống được đồng bộ khi chạy seed. Người dùng có nhiều vai trò nhận tổng các quyền.</CardContent>
      </Card>

      {creating && roles.data && <CreateUserDialog roles={roles.data} onClose={() => setCreating(false)} />}
      {editing && roles.data && <EditUserDialog user={editing} roles={roles.data} onClose={() => setEditing(null)} />}
      {resetting && <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} />}
    </div>
  );
}
