'use client';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, API_URL } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import type { CompanyInfo, CompanySettingsResponse } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { ErrorBox, Loading } from '@/components/ui/states';

const EMPTY: Record<keyof CompanyInfo, string> = {
  name: '', shortName: '', address: '', taxCode: '', phone: '', email: '', website: '', bankAccount: '', bankName: '', representative: '', representativeTitle: '',
};
const FIELDS: { key: keyof CompanyInfo; label: string; wide?: boolean }[] = [
  { key: 'name', label: 'Tên công ty (bắt buộc)', wide: true },
  { key: 'shortName', label: 'Tên viết tắt' },
  { key: 'taxCode', label: 'Mã số thuế' },
  { key: 'address', label: 'Địa chỉ', wide: true },
  { key: 'phone', label: 'Điện thoại' },
  { key: 'email', label: 'Email' },
  { key: 'website', label: 'Website' },
  { key: 'bankAccount', label: 'Số tài khoản' },
  { key: 'bankName', label: 'Ngân hàng', wide: true },
  { key: 'representative', label: 'Người đại diện ký báo giá' },
  { key: 'representativeTitle', label: 'Chức vụ người ký' },
];

/** Thông tin doanh nghiệp + logo in trên mọi file xuất. Không có giá trị mặc định ngoài tên công ty đã xác nhận. */
export function CompanyCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['company'], queryFn: () => api<CompanySettingsResponse>('/settings/company') });
  const [f, setF] = useState(EMPTY);
  const [saved, setSaved] = useState(false);
  const [logoVer, setLogoVer] = useState(0);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (q.data?.company) setF(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, q.data!.company![k as keyof CompanyInfo] ?? ''])) as typeof EMPTY);
  }, [q.data]);
  const save = useMutation({
    mutationFn: () => api<CompanySettingsResponse>('/settings/company', { method: 'PUT', json: f }),
    onSuccess: (d) => { qc.setQueryData(['company'], d); setSaved(true); },
  });
  const upload = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      return api<CompanySettingsResponse>('/settings/company/logo', { method: 'POST', body: fd });
    },
    onSuccess: (d) => { qc.setQueryData(['company'], d); setLogoVer((v) => v + 1); if (fileRef.current) fileRef.current.value = ''; },
  });
  const remove = useMutation({
    mutationFn: () => api<CompanySettingsResponse>('/settings/company/logo', { method: 'DELETE' }),
    onSuccess: (d) => { qc.setQueryData(['company'], d); setConfirmRemove(false); },
  });
  return (
    <Card>
      <CardHeader><CardTitle>Thông tin doanh nghiệp (in trên file xuất)</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {q.isLoading && <Loading />}
        {q.error && <ErrorBox error={q.error} />}
        {q.data && (
          <>
            <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); setSaved(false); save.mutate(); }}>
              {FIELDS.map((x) => (
                <Field key={x.key} label={x.label} className={x.wide ? 'col-span-2' : undefined}>
                  <Input aria-label={x.label} value={f[x.key]} onChange={(e) => { setSaved(false); setF({ ...f, [x.key]: e.target.value }); }} required={x.key === 'name'} />
                </Field>
              ))}
              <div className="col-span-2 flex items-center justify-end gap-3">
                {saved && <span className="text-xs text-emerald-700">Đã lưu thông tin doanh nghiệp</span>}
                <Button type="submit" disabled={save.isPending}>Lưu thông tin</Button>
              </div>
              {save.error && <ErrorBox error={save.error} className="col-span-2" />}
            </form>
            <div className="flex flex-wrap items-center gap-4 border-t pt-4">
              <div className="flex h-16 w-40 items-center justify-center rounded border bg-slate-50">
                {q.data.logo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={`${API_URL}/settings/company/logo?v=${logoVer}-${q.data.logo.updatedAt}`} alt="Logo công ty" className="max-h-14 max-w-36 object-contain" />
                  : <span className="text-xs text-slate-400">Chưa có logo</span>}
              </div>
              <div className="space-y-1 text-sm">
                <input ref={fileRef} type="file" accept="image/png,image/jpeg" aria-label="Chọn logo" className="text-xs" onChange={(e) => { const file = e.target.files?.[0]; if (file) upload.mutate(file); }} />
                <p className="text-xs text-slate-500">PNG hoặc JPEG, tối đa 2 MB. {q.data.logo && `Hiện tại: ${q.data.logo.fileName} (${formatBytes(q.data.logo.size)})`}</p>
                {q.data.logo && <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => setConfirmRemove(true)}>Gỡ logo</button>}
                {upload.error && <ErrorBox error={upload.error} />}
              </div>
            </div>
          </>
        )}
      </CardContent>
      <Dialog open={confirmRemove} onClose={() => setConfirmRemove(false)} title="Gỡ logo">
        <p className="text-sm">Gỡ logo khỏi các file xuất từ nay về sau? File logo cũ vẫn được lưu trữ; các báo giá đã phát hành không thay đổi.</p>
        {remove.error && <ErrorBox error={remove.error} />}
        <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setConfirmRemove(false)}>Hủy</Button><Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()}>Gỡ logo</Button></div>
      </Dialog>
    </Card>
  );
}
