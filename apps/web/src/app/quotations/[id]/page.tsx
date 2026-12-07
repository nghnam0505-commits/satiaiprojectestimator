'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Estimate, Quotation } from '@/lib/types';
import { formatDateTime, formatNumber, formatVnd, rateToPercent } from '@/lib/format';
import { ExportButtons } from '@/components/export-buttons';
import { PageHeader } from '@/components/page-header';
import { QuotationStatusBadge } from '@/components/quotation-status';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';

type Form = {
  title: string; recipientName: string; recipientAddress: string; attentionTo: string; quoteDate: string; validityDays: string;
  paymentTerms: string; deliveryTerms: string; warrantyTerms: string; otherTerms: string; note: string;
};
const toForm = (q: Quotation): Form => ({
  title: q.title, recipientName: q.recipientName ?? '', recipientAddress: q.recipientAddress ?? '', attentionTo: q.attentionTo ?? '', quoteDate: q.quoteDate,
  validityDays: q.validityDays ? String(q.validityDays) : '', paymentTerms: q.paymentTerms ?? '', deliveryTerms: q.deliveryTerms ?? '',
  warrantyTerms: q.warrantyTerms ?? '', otherTerms: q.otherTerms ?? '', note: q.note ?? '',
});

export default function QuotationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['quotation', id], queryFn: () => api<Quotation>(`/quotations/${id}`) });
  const est = useQuery({ queryKey: ['estimate', q.data?.projectId], queryFn: () => api<Estimate>(`/projects/${q.data!.projectId}/estimate`), enabled: !!q.data && q.data.status === 'DRAFT' });
  const [f, setF] = useState<Form | null>(null);
  const [dirty, setDirty] = useState(false);
  const [dialog, setDialog] = useState<'issue' | 'cancel' | null>(null);
  const [issueNote, setIssueNote] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [syncNo, setSyncNo] = useState('');
  useEffect(() => { if (q.data) { setF(toForm(q.data)); setDirty(false); } }, [q.data]);
  const done = (d: Quotation) => { qc.setQueryData(['quotation', id], d); qc.invalidateQueries({ queryKey: ['quotations'] }); setDialog(null); };
  const save = useMutation({
    mutationFn: () => api<Quotation>(`/quotations/${id}`, { method: 'PUT', json: { expectedVersion: q.data!.version, ...f, validityDays: f!.validityDays || null } }),
    onSuccess: done,
  });
  const issue = useMutation({ mutationFn: () => api<Quotation>(`/quotations/${id}/issue`, { method: 'POST', json: { expectedVersion: q.data!.version, note: issueNote } }), onSuccess: done });
  const revise = useMutation({ mutationFn: () => api<Quotation>(`/quotations/${id}/revise`, { method: 'POST' }), onSuccess: done });
  const cancel = useMutation({ mutationFn: () => api<Quotation>(`/quotations/${id}/cancel`, { method: 'POST', json: { reason: cancelReason } }), onSuccess: done });
  const sync = useMutation({
    mutationFn: (no: number) => api<Quotation>(`/quotations/${id}/sync`, { method: 'POST', json: { expectedVersion: q.data!.version, estimateRevisionNo: no } }),
    onSuccess: done,
  });

  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  const x = q.data!;
  if (!f) return <Loading />;
  const draft = x.status === 'DRAFT';
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setDirty(true); setF({ ...f, [k]: e.target.value }); };
  const approvedRevs = (est.data?.revisions ?? []).filter((r) => r.approvals[0]?.action === 'APPROVE').map((r) => r.revisionNo);
  let lastDisc: string | null = null;

  return (
    <div className="space-y-4">
      <Link href="/quotations" className="text-xs text-accent hover:underline">← Danh sách báo giá</Link>
      <PageHeader
        title={`Báo giá ${x.code}`}
        description={`${x.project.code} – ${x.project.name} · lập từ dự toán R${x.estimateRevisionNo} (đã duyệt nội bộ)`}
        actions={<>
          <QuotationStatusBadge status={x.status} revisionNo={x.currentRevisionNo} />
          {draft && <Button variant="accent" disabled={dirty} title={dirty ? 'Lưu thay đổi trước khi phát hành' : undefined} onClick={() => setDialog('issue')}>Phát hành L{x.currentRevisionNo + 1}</Button>}
          {x.status === 'ISSUED' && <Button variant="outline" disabled={revise.isPending} onClick={() => revise.mutate()}>Sửa đổi</Button>}
          {x.status !== 'CANCELLED' && <Button variant="outline" onClick={() => setDialog('cancel')}>Hủy báo giá</Button>}
        </>}
      />
      {revise.error && <ErrorBox error={revise.error} />}
      {x.status === 'CANCELLED' && <ErrorBox error={new Error(`Báo giá đã hủy ${formatDateTime(x.cancelledAt)}: ${x.cancelReason ?? ''}`)} />}
      {x.status === 'ISSUED' && <p className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">Đã phát hành bản L{x.currentRevisionNo}. Bản đã phát hành không sửa được – bấm “Sửa đổi” để lập bản sửa đổi L{x.currentRevisionNo + 1}.</p>}

      <Card>
        <CardHeader><CardTitle>Thông tin báo giá</CardTitle>{draft && <ExportButtons path={`/quotations/${id}/export`} label="Xuất bản nháp" testId="export-draft" />}</CardHeader>
        <CardContent>
          <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <fieldset disabled={!draft} className="col-span-2 grid grid-cols-2 gap-3">
              <Field label="Tiêu đề" className="col-span-2"><Input aria-label="Tiêu đề" value={f.title} onChange={set('title')} required /></Field>
              <Field label="Kính gửi (khách hàng)"><Input aria-label="Kính gửi" value={f.recipientName} onChange={set('recipientName')} /></Field>
              <Field label="Người nhận / bộ phận"><Input aria-label="Người nhận" value={f.attentionTo} onChange={set('attentionTo')} /></Field>
              <Field label="Địa chỉ khách hàng" className="col-span-2"><Input aria-label="Địa chỉ khách hàng" value={f.recipientAddress} onChange={set('recipientAddress')} /></Field>
              <Field label="Ngày báo giá"><Input type="date" aria-label="Ngày báo giá" value={f.quoteDate} onChange={set('quoteDate')} required /></Field>
              <Field label="Hiệu lực (ngày)" hint="Để trống nếu không ghi"><Input aria-label="Hiệu lực" inputMode="numeric" value={f.validityDays} onChange={set('validityDays')} /></Field>
              <Field label="Điều khoản thanh toán" className="col-span-2"><Textarea aria-label="Điều khoản thanh toán" value={f.paymentTerms} onChange={set('paymentTerms')} /></Field>
              <Field label="Giao hàng / tiến độ"><Textarea aria-label="Giao hàng" value={f.deliveryTerms} onChange={set('deliveryTerms')} /></Field>
              <Field label="Bảo hành"><Textarea aria-label="Bảo hành" value={f.warrantyTerms} onChange={set('warrantyTerms')} /></Field>
              <Field label="Điều khoản khác"><Textarea aria-label="Điều khoản khác" value={f.otherTerms} onChange={set('otherTerms')} /></Field>
              <Field label="Ghi chú"><Textarea aria-label="Ghi chú" value={f.note} onChange={set('note')} /></Field>
            </fieldset>
            {draft && (
              <div className="col-span-2 flex items-center justify-between gap-2">
                <p className="text-xs text-slate-500">Điều khoản không được điền sẵn – nhập theo thỏa thuận với khách hàng. Ô để trống sẽ không in.</p>
                <Button type="submit" disabled={save.isPending || !dirty}>Lưu</Button>
              </div>
            )}
            {save.error && <ErrorBox error={save.error} className="col-span-2" />}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Hạng mục báo giá ({x.items.length} dòng)</CardTitle>
          {draft && (
            <div className="flex items-center gap-2">
              <Select aria-label="Phiên bản dự toán" className="h-8 w-28 text-xs" value={syncNo} onChange={(e) => setSyncNo(e.target.value)}>
                <option value="">Dự toán…</option>
                {approvedRevs.map((n) => <option key={n} value={n}>R{n}</option>)}
              </Select>
              <Button size="sm" variant="outline" disabled={!syncNo || sync.isPending} onClick={() => sync.mutate(Number(syncNo))}>Cập nhật giá từ dự toán</Button>
            </div>
          )}
        </CardHeader>
        {sync.error && <ErrorBox error={sync.error} className="m-3" />}
        <p className="px-4 pb-2 text-xs text-slate-500">Đơn giá, thuế, thành tiền sao chép nguyên từ phiên bản dự toán đã duyệt – không sửa tay tại đây. Muốn đổi giá: sửa dự toán, lưu và duyệt phiên bản mới rồi bấm “Cập nhật giá từ dự toán”.</p>
        {x.items.length === 0 ? <Empty>Không có dòng nào.</Empty> : (
          <Table>
            <thead><tr><Th>STT</Th><Th>Hạng mục / mô tả</Th><Th>Hãng / xuất xứ</Th><Th>ĐVT</Th><Th className="text-right">Số lượng</Th><Th className="text-right">Đơn giá</Th><Th className="text-right">Thành tiền</Th><Th>Thuế</Th></tr></thead>
            <tbody>
              {x.items.flatMap((i, idx) => {
                const rows = [];
                if (i.disciplineName !== lastDisc) {
                  lastDisc = i.disciplineName;
                  rows.push(<tr key={`d-${i.id}`} className="bg-slate-50"><Td colSpan={8} className="font-semibold text-navy">{i.disciplineName ?? 'Khác'}</Td></tr>);
                }
                rows.push(
                  <tr key={i.id}>
                    <Td className="text-center">{idx + 1}</Td>
                    <Td><div className="font-medium">{i.name}</div>{i.description && <div className="text-xs text-slate-500">{i.description}</div>}{i.categoryName && <div className="text-xs text-slate-400">{i.categoryName}</div>}</Td>
                    <Td className="text-xs">{[i.brand, i.model, i.origin].filter(Boolean).join(' · ') || '—'}</Td>
                    <Td>{i.unitName ?? '—'}</Td>
                    <Td className="num text-right">{formatNumber(i.quantity)}</Td>
                    <Td className="num text-right">{formatVnd(i.unitPrice)}</Td>
                    <Td className="num text-right">{formatVnd(i.amount)}</Td>
                    <Td className="text-xs">{i.taxCode ?? '—'}{i.taxRate !== null && ` (${rateToPercent(i.taxRate) || '0'}%)`}</Td>
                  </tr>,
                );
                return rows;
              })}
            </tbody>
          </Table>
        )}
        <div className="ml-auto max-w-md space-y-1 p-4 text-sm" data-testid="quotation-totals">
          <Row label="Cộng tiền hàng" value={formatVnd(x.subtotal)} />
          {x.discount !== '0' && <Row label="Chiết khấu" value={`- ${formatVnd(x.discount)}`} />}
          {x.discount !== '0' && <Row label="Sau chiết khấu" value={formatVnd(x.afterDiscount)} />}
          {x.vatByRate.map((v) => <Row key={v.key} label={`Thuế GTGT ${v.key}${v.rate ? ` (${rateToPercent(v.rate)}%)` : ''}`} value={formatVnd(v.vat)} />)}
          <Row label="TỔNG THANH TOÁN" value={formatVnd(x.totalPayment)} strong />
        </div>
      </Card>

      <Card>
        <CardHeader><CardTitle>Các bản đã phát hành</CardTitle></CardHeader>
        {x.revisions.length === 0 ? <Empty>Chưa phát hành. Bản nháp xuất ra có dấu “BẢN NHÁP – CHƯA PHÁT HÀNH”.</Empty> : (
          <Table>
            <thead><tr><Th>Bản</Th><Th>Phát hành lúc</Th><Th className="text-right">Tổng thanh toán</Th><Th>Ghi chú</Th><Th className="text-right">Xuất file gửi khách</Th></tr></thead>
            <tbody>
              {x.revisions.map((r) => (
                <tr key={r.id}>
                  <Td className="font-medium">L{r.revisionNo}{r.revisionNo === x.currentRevisionNo && x.status === 'ISSUED' && <Badge tone="green" className="ml-2">Hiện hành</Badge>}</Td>
                  <Td className="text-xs">{formatDateTime(r.issuedAt)}</Td>
                  <Td className="num text-right">{formatVnd(r.totalPayment)}</Td>
                  <Td className="text-xs">{r.note ?? '—'}</Td>
                  <Td className="flex justify-end"><ExportButtons path={`/quotations/${id}/export`} body={{ revisionNo: r.revisionNo }} label={`L${r.revisionNo}`} testId={`export-L${r.revisionNo}`} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Dialog open={dialog === 'issue'} onClose={() => setDialog(null)} title={`Phát hành báo giá L${x.currentRevisionNo + 1}`}>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); issue.mutate(); }}>
          <p className="text-sm">Bản phát hành được lưu cố định (nội dung, tổng tiền, thông tin công ty tại thời điểm này) và không sửa được. Tổng thanh toán: <b>{formatVnd(x.totalPayment)}</b>.</p>
          <Field label="Ghi chú phát hành"><Input aria-label="Ghi chú phát hành" value={issueNote} onChange={(e) => setIssueNote(e.target.value)} /></Field>
          {issue.error && <ErrorBox error={issue.error} />}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setDialog(null)}>Hủy</Button><Button type="submit" variant="accent" disabled={issue.isPending}>Xác nhận phát hành</Button></div>
        </form>
      </Dialog>
      <Dialog open={dialog === 'cancel'} onClose={() => setDialog(null)} title={`Hủy báo giá ${x.code}`}>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); cancel.mutate(); }}>
          <p className="text-sm">Báo giá bị hủy không phát hành / sửa đổi được nữa. Các bản đã phát hành và file đã xuất vẫn được lưu.</p>
          <Field label="Lý do hủy (bắt buộc)"><Input aria-label="Lý do hủy" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} required minLength={3} /></Field>
          {cancel.error && <ErrorBox error={cancel.error} />}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setDialog(null)}>Không</Button><Button type="submit" variant="destructive" disabled={cancel.isPending}>Xác nhận hủy</Button></div>
        </form>
      </Dialog>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex justify-between gap-4 ${strong ? 'border-t pt-1 text-base font-semibold text-navy' : ''}`}><span>{label}</span><span className="num">{value}</span></div>;
}
