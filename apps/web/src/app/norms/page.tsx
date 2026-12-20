'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { NORM_TYPES } from '@sati/shared-types';
import { api, qs } from '@/lib/api';
import type { Norm } from '@/lib/types';
import { formatDateTime, formatNumber } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { LibraryImportButton } from '@/components/library-import-dialog';

type Mode = { kind: 'new' } | { kind: 'version'; norm: Norm } | { kind: 'confirm'; norm: Norm } | { kind: 'deactivate'; norm: Norm } | null;

/** Thư viện định mức (Phần 5.4): có phiên bản, người xác nhận, nguồn tham chiếu. BOQ chỉ dùng định mức đã xác nhận. */
export default function NormsPage() {
  const qc = useQueryClient();
  const [all, setAll] = useState(false);
  const [mode, setMode] = useState<Mode>(null);
  const q = useQuery({ queryKey: ['norms', all], queryFn: () => api<Norm[]>(`/norms${qs({ includeInactive: all || undefined })}`) });
  const done = () => { setMode(null); qc.invalidateQueries({ queryKey: ['norms'] }); };
  return (
    <div>
      <PageHeader title="Thư viện định mức" description="Định mức vật tư, nhân công, hao hụt… Mỗi lần thay đổi tạo phiên bản mới (không ghi đè). Chỉ định mức đã được người có thẩm quyền xác nhận mới dùng được trong BOQ."
        actions={<><LibraryImportButton kind="NORM" invalidate={['norms']} /><Button variant="accent" onClick={() => setMode({ kind: 'new' })}>+ Thêm định mức</Button></>} />
      <Card>
        <div className="p-3 text-xs"><label className="flex items-center gap-2"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Hiện cả phiên bản cũ / ngừng dùng</label></div>
        {q.isLoading && <Loading />}
        {q.error && <ErrorBox error={q.error} className="m-3" />}
        {q.data?.length === 0 && <Empty>Chưa có định mức nào. Không có định mức mặc định – người dùng tự khai báo kèm nguồn tham chiếu.</Empty>}
        {q.data && q.data.length > 0 && (
          <Table>
            <thead><tr><Th>Mã</Th><Th>Phiên bản</Th><Th>Tên</Th><Th>Loại</Th><Th className="text-right">Giá trị</Th><Th>Đơn vị</Th><Th>Phạm vi / nguồn</Th><Th>Xác nhận</Th><Th /></tr></thead>
            <tbody>
              {q.data.map((n) => (
                <tr key={n.id} className={n.isActive ? '' : 'opacity-60'}>
                  <Td className="font-mono text-xs">{n.code}</Td>
                  <Td>v{n.version}{!n.isActive && <Badge className="ml-1">Ngừng dùng</Badge>}</Td>
                  <Td className="font-medium">{n.name}</Td>
                  <Td className="text-xs">{NORM_TYPES[n.normType as keyof typeof NORM_TYPES] ?? n.normType}</Td>
                  <Td className="num text-right">{formatNumber(n.value)}</Td>
                  <Td className="text-xs">{n.unit} / {n.baseUnit}</Td>
                  <Td className="max-w-[260px] text-xs text-slate-600">{n.scope}{n.referenceSource && <div className="text-slate-400">Nguồn: {n.referenceSource}</div>}</Td>
                  <Td className="text-xs">{n.confirmedAt ? <><Badge tone="green">Đã xác nhận</Badge><div>{n.confirmedBy} · {formatDateTime(n.confirmedAt)}</div></> : <Badge tone="amber">Chưa xác nhận</Badge>}</Td>
                  <Td className="whitespace-nowrap">
                    {n.isActive && (
                      <div className="flex gap-1">
                        {!n.confirmedAt && <Button size="sm" variant="accent" onClick={() => setMode({ kind: 'confirm', norm: n })}>Xác nhận</Button>}
                        <Button size="sm" variant="outline" onClick={() => setMode({ kind: 'version', norm: n })}>Phiên bản mới</Button>
                        <Button size="sm" variant="ghost" onClick={() => setMode({ kind: 'deactivate', norm: n })}>Ngừng dùng</Button>
                      </div>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {(mode?.kind === 'new' || mode?.kind === 'version') && <NormDialog base={mode.kind === 'version' ? mode.norm : null} onClose={() => setMode(null)} onSaved={done} />}
      {mode?.kind === 'confirm' && <ConfirmDialog norm={mode.norm} onClose={() => setMode(null)} onSaved={done} />}
      {mode?.kind === 'deactivate' && <DeactivateDialog norm={mode.norm} onClose={() => setMode(null)} onSaved={done} />}
    </div>
  );
}

function NormDialog({ base, onClose, onSaved }: { base: Norm | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    code: base?.code ?? '', name: base?.name ?? '', normType: base?.normType ?? 'MATERIAL', value: base?.value ?? '', unit: base?.unit ?? '',
    baseUnit: base?.baseUnit ?? '', scope: base?.scope ?? '', referenceSource: base?.referenceSource ?? '', note: '',
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, value: f.value.trim().replace(',', '.') };
      return base ? api(`/norms/${base.id}/new-version`, { method: 'POST', json: body }) : api('/norms', { method: 'POST', json: body });
    },
    onSuccess: onSaved,
  });
  return (
    <Dialog open onClose={onClose} title={base ? `Phiên bản mới cho ${base.code} (v${base.version + 1})` : 'Thêm định mức'}>
      <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Mã định mức"><Input aria-label="Mã định mức" value={f.code} onChange={set('code')} disabled={!!base} required /></Field>
        <Field label="Loại">
          <Select aria-label="Loại định mức" value={f.normType} onChange={set('normType')}>{Object.entries(NORM_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        </Field>
        <Field label="Tên định mức" className="col-span-2"><Input aria-label="Tên định mức" value={f.name} onChange={set('name')} required /></Field>
        <Field label="Giá trị" hint="ví dụ 35 (mét cáp / 1 điểm)"><Input aria-label="Giá trị định mức" value={f.value} onChange={set('value')} required /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Đơn vị kết quả"><Input aria-label="Đơn vị kết quả" value={f.unit} onChange={set('unit')} placeholder="m" required /></Field>
          <Field label="Đơn vị cơ sở"><Input aria-label="Đơn vị cơ sở" value={f.baseUnit} onChange={set('baseUnit')} placeholder="điểm" required /></Field>
        </div>
        <Field label="Phạm vi áp dụng" className="col-span-2"><Textarea aria-label="Phạm vi áp dụng" value={f.scope} onChange={set('scope')} className="min-h-[50px]" /></Field>
        <Field label="Nguồn tham chiếu" className="col-span-2"><Input aria-label="Nguồn tham chiếu" value={f.referenceSource} onChange={set('referenceSource')} /></Field>
        {base && <p className="col-span-2 text-xs text-slate-500">Phiên bản cũ được giữ lại (ngừng dùng). Phiên bản mới cần xác nhận lại trước khi dùng trong BOQ; các dòng BOQ cũ giữ nguyên số liệu đã tính.</p>}
        {save.error && <ErrorBox error={save.error} className="col-span-2" />}
        <div className="col-span-2 flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={save.isPending}>Lưu</Button></div>
      </form>
    </Dialog>
  );
}

function ConfirmDialog({ norm, onClose, onSaved }: { norm: Norm; onClose: () => void; onSaved: () => void }) {
  const [by, setBy] = useState('');
  const save = useMutation({ mutationFn: () => api(`/norms/${norm.id}/confirm`, { method: 'POST', json: { confirmedBy: by } }), onSuccess: onSaved });
  return (
    <Dialog open onClose={onClose} title={`Xác nhận định mức ${norm.code} v${norm.version}`}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <p className="text-sm">{norm.name}: <b>{formatNumber(norm.value)} {norm.unit} / {norm.baseUnit}</b></p>
        <Field label="Người xác nhận"><Input aria-label="Người xác nhận" value={by} onChange={(e) => setBy(e.target.value)} required /></Field>
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={save.isPending}>Xác nhận</Button></div>
      </form>
    </Dialog>
  );
}

function DeactivateDialog({ norm, onClose, onSaved }: { norm: Norm; onClose: () => void; onSaved: () => void }) {
  const save = useMutation({ mutationFn: () => api(`/norms/${norm.id}/deactivate`, { method: 'POST', json: {} }), onSuccess: onSaved });
  return (
    <Dialog open onClose={onClose} title="Ngừng dùng định mức?">
      <p className="text-sm">Ngừng dùng <b>{norm.code} v{norm.version}</b>? Định mức không bị xóa; các dòng BOQ đã dùng giữ nguyên số liệu, nhưng không chọn được cho dòng mới.</p>
      {save.error && <ErrorBox error={save.error} className="mt-2" />}
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Hủy</Button><Button variant="destructive" disabled={save.isPending} onClick={() => save.mutate()}>Ngừng dùng</Button></div>
    </Dialog>
  );
}
