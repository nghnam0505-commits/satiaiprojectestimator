'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, qs } from '@/lib/api';
import type { LaborRate } from '@/lib/types';
import { formatDate, formatDateTime, formatVnd, parseVndInput } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { LibraryImportButton } from '@/components/library-import-dialog';

type Mode = { kind: 'new' } | { kind: 'version'; rate: LaborRate } | { kind: 'confirm'; rate: LaborRate } | { kind: 'deactivate'; rate: LaborRate } | null;

/** Thư viện đơn giá nhân công: bắt buộc nguồn tham chiếu, có phiên bản, người xác nhận. BOQ chỉ dùng đơn giá đã xác nhận. */
export default function LaborRatesPage() {
  const qc = useQueryClient();
  const [all, setAll] = useState(false);
  const [mode, setMode] = useState<Mode>(null);
  const q = useQuery({ queryKey: ['labor-rates', all], queryFn: () => api<LaborRate[]>(`/labor-rates${qs({ includeInactive: all || undefined })}`) });
  const done = () => { setMode(null); qc.invalidateQueries({ queryKey: ['labor-rates'] }); };
  return (
    <div>
      <PageHeader title="Thư viện đơn giá nhân công" description="Đơn giá nhân công (giá vốn) theo công, giờ, điểm, m… Bắt buộc ghi nguồn tham chiếu. Mỗi lần đổi giá tạo phiên bản mới (không ghi đè). Chỉ đơn giá đã được xác nhận mới dùng được trong BOQ. Hệ thống không có đơn giá mặc định."
        actions={<><LibraryImportButton kind="LABOR_RATE" invalidate={['labor-rates']} /><Button variant="accent" onClick={() => setMode({ kind: 'new' })}>+ Thêm đơn giá</Button></>} />
      <Card>
        <div className="p-3 text-xs"><label className="flex items-center gap-2"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Hiện cả phiên bản cũ / ngừng dùng</label></div>
        {q.isLoading && <Loading />}
        {q.error && <ErrorBox error={q.error} className="m-3" />}
        {q.data?.length === 0 && <Empty>Chưa có đơn giá nhân công nào. Người dùng tự khai báo kèm nguồn (báo giá đội thi công, hợp đồng khoán…).</Empty>}
        {q.data && q.data.length > 0 && (
          <Table data-testid="labor-rates-table">
            <thead><tr><Th>Mã</Th><Th>Phiên bản</Th><Th>Tên / tổ thợ</Th><Th className="text-right">Đơn giá (VND)</Th><Th>Đơn vị</Th><Th>Nguồn / hiệu lực</Th><Th>Xác nhận</Th><Th>Dòng BOQ</Th><Th /></tr></thead>
            <tbody>
              {q.data.map((r) => (
                <tr key={r.id} className={r.isActive ? '' : 'opacity-60'}>
                  <Td className="font-mono text-xs">{r.code}</Td>
                  <Td>v{r.version}{!r.isActive && <Badge className="ml-1">Ngừng dùng</Badge>}</Td>
                  <Td className="font-medium">{r.name}{r.trade && <div className="text-xs font-normal text-slate-500">{r.trade}</div>}</Td>
                  <Td className="num text-right">{formatVnd(r.rate)}</Td>
                  <Td className="text-xs">{r.unit}</Td>
                  <Td className="max-w-[260px] text-xs text-slate-600">{r.referenceSource}{r.effectiveFrom && <div className="text-slate-400">Hiệu lực từ {formatDate(r.effectiveFrom)}</div>}{r.scope && <div className="text-slate-400">{r.scope}</div>}</Td>
                  <Td className="text-xs">{r.confirmedAt ? <><Badge tone="green">Đã xác nhận</Badge><div>{r.confirmedBy} · {formatDateTime(r.confirmedAt)}</div></> : <Badge tone="amber">Chưa xác nhận</Badge>}</Td>
                  <Td className="text-xs">{r._count?.boqItems ?? 0}</Td>
                  <Td className="whitespace-nowrap">
                    {r.isActive && (
                      <div className="flex gap-1">
                        {!r.confirmedAt && <Button size="sm" variant="accent" onClick={() => setMode({ kind: 'confirm', rate: r })}>Xác nhận</Button>}
                        <Button size="sm" variant="outline" onClick={() => setMode({ kind: 'version', rate: r })}>Phiên bản mới</Button>
                        <Button size="sm" variant="ghost" onClick={() => setMode({ kind: 'deactivate', rate: r })}>Ngừng dùng</Button>
                      </div>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {(mode?.kind === 'new' || mode?.kind === 'version') && <RateDialog base={mode.kind === 'version' ? mode.rate : null} onClose={() => setMode(null)} onSaved={done} />}
      {mode?.kind === 'confirm' && <ConfirmDialog rate={mode.rate} onClose={() => setMode(null)} onSaved={done} />}
      {mode?.kind === 'deactivate' && <DeactivateDialog rate={mode.rate} onClose={() => setMode(null)} onSaved={done} />}
    </div>
  );
}

function RateDialog({ base, onClose, onSaved }: { base: LaborRate | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    code: base?.code ?? '', name: base?.name ?? '', trade: base?.trade ?? '', unit: base?.unit ?? '', rate: base ? formatVnd(base.rate) : '',
    referenceSource: base?.referenceSource ?? '', effectiveFrom: base?.effectiveFrom?.slice(0, 10) ?? '', scope: base?.scope ?? '', note: '',
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, rate: parseVndInput(f.rate), effectiveFrom: f.effectiveFrom || null };
      return base ? api(`/labor-rates/${base.id}/new-version`, { method: 'POST', json: body }) : api('/labor-rates', { method: 'POST', json: body });
    },
    onSuccess: onSaved,
  });
  return (
    <Dialog open onClose={onClose} title={base ? `Phiên bản mới cho ${base.code} (v${base.version + 1})` : 'Thêm đơn giá nhân công'}>
      <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Mã đơn giá"><Input aria-label="Mã đơn giá" value={f.code} onChange={set('code')} disabled={!!base} required /></Field>
        <Field label="Tổ thợ / chuyên môn"><Input aria-label="Tổ thợ" value={f.trade} onChange={set('trade')} placeholder="Điện, mạng, nội thất…" /></Field>
        <Field label="Tên đơn giá" className="col-span-2"><Input aria-label="Tên đơn giá" value={f.name} onChange={set('name')} required /></Field>
        <Field label="Đơn giá (VND, giá vốn)"><Input aria-label="Đơn giá nhân công" inputMode="numeric" value={f.rate} onChange={set('rate')} required /></Field>
        <Field label="Đơn vị tính"><Input aria-label="Đơn vị tính" value={f.unit} onChange={set('unit')} placeholder="công, giờ, điểm, m…" required /></Field>
        <Field label="Nguồn tham chiếu (bắt buộc)" className="col-span-2" hint="vd. Báo giá đội thi công A ngày 01/12/2026, hợp đồng khoán số…"><Input aria-label="Nguồn tham chiếu" value={f.referenceSource} onChange={set('referenceSource')} required /></Field>
        <Field label="Hiệu lực từ ngày"><Input aria-label="Hiệu lực từ" type="date" value={f.effectiveFrom} onChange={set('effectiveFrom')} /></Field>
        <Field label="Phạm vi áp dụng"><Input aria-label="Phạm vi áp dụng" value={f.scope} onChange={set('scope')} /></Field>
        <Field label="Ghi chú" className="col-span-2"><Textarea aria-label="Ghi chú" value={f.note} onChange={set('note')} className="min-h-[50px]" /></Field>
        {base && <p className="col-span-2 text-xs text-slate-500">Phiên bản cũ được giữ lại (ngừng dùng). Phiên bản mới cần xác nhận lại; sau đó bấm “Cập nhật giá thư viện” trong BOQ để các dòng nháp chuyển sang giá mới.</p>}
        {save.error && <ErrorBox error={save.error} className="col-span-2" />}
        <div className="col-span-2 flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={save.isPending}>Lưu</Button></div>
      </form>
    </Dialog>
  );
}

function ConfirmDialog({ rate, onClose, onSaved }: { rate: LaborRate; onClose: () => void; onSaved: () => void }) {
  const [by, setBy] = useState('');
  const save = useMutation({ mutationFn: () => api(`/labor-rates/${rate.id}/confirm`, { method: 'POST', json: { confirmedBy: by } }), onSuccess: onSaved });
  return (
    <Dialog open onClose={onClose} title={`Xác nhận đơn giá ${rate.code} v${rate.version}`}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <p className="text-sm">{rate.name}: <b>{formatVnd(rate.rate)} đ / {rate.unit}</b></p>
        <p className="text-xs text-slate-500">Nguồn: {rate.referenceSource}</p>
        <Field label="Người xác nhận"><Input aria-label="Người xác nhận" value={by} onChange={(e) => setBy(e.target.value)} required /></Field>
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={save.isPending}>Xác nhận</Button></div>
      </form>
    </Dialog>
  );
}

function DeactivateDialog({ rate, onClose, onSaved }: { rate: LaborRate; onClose: () => void; onSaved: () => void }) {
  const save = useMutation({ mutationFn: () => api(`/labor-rates/${rate.id}/deactivate`, { method: 'POST', json: {} }), onSuccess: onSaved });
  return (
    <Dialog open onClose={onClose} title="Ngừng dùng đơn giá?">
      <p className="text-sm">Ngừng dùng <b>{rate.code} v{rate.version}</b>? Đơn giá không bị xóa; các dòng BOQ đã dùng giữ nguyên số liệu, nhưng không chọn được cho dòng mới.</p>
      {save.error && <ErrorBox error={save.error} className="mt-2" />}
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Hủy</Button><Button variant="destructive" disabled={save.isPending} onClick={() => save.mutate()}>Ngừng dùng</Button></div>
    </Dialog>
  );
}
