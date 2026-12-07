'use client';
import Link from 'next/link';
import { use, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { COST_BASES, COST_BASIS_LABELS } from '@sati/shared-types';
import { api } from '@/lib/api';
import type { ImportBatch, ImportRow } from '@/lib/types';
import { useCategories, useSuppliers } from '@/lib/queries';
import { formatDateTime, formatNumber, formatVnd, percentToRate } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Table, Td, Th } from '@/components/ui/table';
import { ErrorBox, Loading } from '@/components/ui/states';

type Decision = ImportRow['decision'];
const DECISION_LABEL: Record<Decision, string> = { CREATE_NEW: 'Tạo vật tư mới', LINK_EXISTING: 'Liên kết vật tư có sẵn', SKIP: 'Bỏ qua' };
const STATUS_LABEL = { DRAFT: 'Nháp – chưa ghi vào thư viện', CONFIRMED: 'Đã xác nhận', CANCELLED: 'Đã hủy' } as const;

export default function ImportPreview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();
  const b = useQuery({ queryKey: ['import', id], queryFn: () => api<ImportBatch>(`/imports/${id}`) });
  const suppliers = useSuppliers();
  const cats = useCategories();
  const [decisions, setDecisions] = useState<Record<number, Decision>>({});
  const [filter, setFilter] = useState<'all' | 'errors' | 'warnings' | 'new' | 'linked'>('all');
  const [showGroups, setShowGroups] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [opt, setOpt] = useState({
    recordPurchasePrices: true, supplierId: '', quoteDate: new Date().toISOString().slice(0, 10), priceIncludesVat: false, vatPercent: '',
    costBasis: 'EX_VAT', recordReferencePrices: true, categoryId: '',
  });
  const batch = b.data;
  const decisionOf = (r: ImportRow) => decisions[r.rowNumber] ?? r.decision;
  const rows = useMemo(() => (batch?.rows ?? []).filter((r) => {
    if (r.isGroup) return showGroups && filter === 'all';
    if (filter === 'errors') return r.errors.length > 0;
    if (filter === 'warnings') return r.warnings.length > 0;
    if (filter === 'new') return decisionOf(r) === 'CREATE_NEW';
    if (filter === 'linked') return decisionOf(r) === 'LINK_EXISTING';
    return true;
  }), [batch, filter, showGroups, decisions]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => {
    const c = { CREATE_NEW: 0, LINK_EXISTING: 0, SKIP: 0 };
    for (const r of batch?.rows ?? []) if (!r.isGroup) c[decisionOf(r)]++;
    return c;
  }, [batch, decisions]); // eslint-disable-line react-hooks/exhaustive-deps

  const confirm = useMutation({
    mutationFn: () => api<{ result: NonNullable<ImportBatch['summary']['result']> }>(`/imports/${id}/confirm`, {
      method: 'POST',
      json: {
        recordPurchasePrices: opt.recordPurchasePrices, supplierId: opt.supplierId, quoteDate: opt.quoteDate,
        priceIncludesVat: opt.priceIncludesVat, vatRate: opt.vatPercent ? percentToRate(opt.vatPercent) : '', costBasis: opt.costBasis,
        recordReferencePrices: opt.recordReferencePrices, categoryId: opt.categoryId,
        decisions: Object.entries(decisions).map(([rowNumber, decision]) => ({ rowNumber: Number(rowNumber), decision })),
      },
    }),
    onSuccess: () => {
      setConfirming(false);
      qc.invalidateQueries({ queryKey: ['import', id] });
      qc.invalidateQueries({ queryKey: ['materials'] });
    },
  });
  const cancel = useMutation({ mutationFn: () => api(`/imports/${id}/cancel`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['import', id] }) });

  if (b.isLoading) return <Loading />;
  if (b.error) return <ErrorBox error={b.error} />;
  const s = batch!.summary;
  const draft = batch!.status === 'DRAFT';
  const set = (k: keyof typeof opt) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setOpt((p) => ({ ...p, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value }));
  const vatMissing = opt.recordPurchasePrices && opt.priceIncludesVat && !percentToRate(opt.vatPercent);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Xem trước import"
        description={`${batch!.fileName} · sheet “${batch!.sheetName}” · tạo lúc ${formatDateTime(batch!.createdAt)}`}
        actions={batch!.projectId ? <Link href={`/projects/${batch!.projectId}`}><Button variant="outline">← Dự án</Button></Link> : undefined}
      />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={draft ? 'amber' : batch!.status === 'CONFIRMED' ? 'green' : 'slate'}>{STATUS_LABEL[batch!.status]}</Badge>
        <span className="text-slate-500">{s.items} hạng mục · {s.groups} nhóm · {s.mergedContinuationRows} dòng mô tả đã gộp · {s.skippedRows.length} dòng tổng bỏ qua</span>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {[
          ['Dòng có lỗi', s.rowsWithErrors, 'errors'], ['Dòng cảnh báo', s.rowsWithWarnings, 'warnings'], ['Trùng mã', s.matchedByCode, 'linked'],
          ['Trùng tên', s.matchedByName, 'linked'], ['Đề xuất tạo mới', s.proposedNew, 'new'], ['Có giá nhập', s.withPurchasePrice, 'all'],
        ].map(([label, v, f]) => (
          <button key={label as string} onClick={() => setFilter(f as typeof filter)} className="rounded-lg border border-slate-200 bg-white p-3 text-left hover:border-accent">
            <div className="text-xs text-slate-500">{label}</div><div className="num text-xl font-semibold text-navy">{v as number}</div>
          </button>
        ))}
      </div>

      {s.result && (
        <Card><CardContent className="text-sm">
          <b>Kết quả:</b> tạo mới {s.result.created} vật tư, liên kết {s.result.linked}, bỏ qua {s.result.skipped}; ghi {s.result.quotes} báo giá (giá nhập) và {s.result.references} giá tham khảo.
          {s.result.unitsCreated.length > 0 && <> Đơn vị mới: {s.result.unitsCreated.join(', ')}.</>}
          {s.result.priceSkipped.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs text-amber-700">{s.result.priceSkipped.map((x) => <li key={x}>{x}</li>)}</ul>}
        </CardContent></Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Dữ liệu đọc được</CardTitle>
          <div className="flex items-center gap-3 text-xs">
            <Select className="h-8 w-48" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Lọc dòng">
              <option value="all">Tất cả dòng</option><option value="errors">Chỉ dòng lỗi</option><option value="warnings">Chỉ dòng cảnh báo</option>
              <option value="new">Sẽ tạo mới</option><option value="linked">Liên kết có sẵn</option>
            </Select>
            <label className="flex items-center gap-1"><input type="checkbox" checked={showGroups} onChange={(e) => setShowGroups(e.target.checked)} /> Hiện dòng nhóm</label>
          </div>
        </CardHeader>
        <Table className="text-xs">
          <thead><tr>
            <Th>Dòng</Th><Th>STT</Th><Th>Tên / mô tả</Th><Th>Xuất xứ</Th><Th>ĐVT</Th><Th className="text-right">SL</Th>
            <Th className="text-right">Đơn giá bán</Th><Th className="text-right">Đơn giá nhập</Th><Th className="text-right">Giá TT / đã thầu</Th><Th>Đối chiếu thư viện</Th><Th>Xử lý</Th>
          </tr></thead>
          <tbody>
            {rows.map((r) => {
              const n = r.parsed.numbers;
              const d = decisionOf(r);
              return (
                <tr key={r.id} className={r.isGroup ? 'bg-slate-50 font-semibold' : r.errors.length ? 'bg-red-50/40' : ''}>
                  <Td className="font-mono">{r.rowNumber}{r.mergedRows.length > 0 && <div className="text-[10px] font-normal text-slate-400">+{r.mergedRows.join(',')}</div>}</Td>
                  <Td>{r.lineNo ?? ''}</Td>
                  <Td className="max-w-sm">
                    <div>{r.parsed.name ?? <span className="text-red-600">(trống)</span>}</div>
                    {r.parsed.specification && <details className="font-normal text-slate-500"><summary className="cursor-pointer">Thông số</summary><div className="whitespace-pre-line">{r.parsed.specification}</div></details>}
                    {r.errors.map((e) => <div key={e.field + e.message} className="font-normal text-red-600">✖ {e.cell ? `${e.cell}: ` : ''}{e.message}</div>)}
                    {r.warnings.map((w) => <div key={w.field + w.message} className="font-normal text-amber-700">⚠ {w.message}</div>)}
                  </Td>
                  <Td>{r.parsed.origin ?? ''}</Td>
                  <Td>{r.parsed.unit ?? ''}</Td>
                  <Td className="num text-right">{formatNumber(n.quantity ?? null)}</Td>
                  <Td className="num text-right">{n.selling_unit_price ? formatVnd(n.selling_unit_price) : ''}</Td>
                  <Td className="num text-right font-medium">{n.purchase_unit_price ? formatVnd(n.purchase_unit_price) : ''}</Td>
                  <Td className="num text-right text-slate-500">{[n.market_unit_price, n.awarded_unit_price].filter(Boolean).map((x) => formatVnd(x)).join(' / ')}</Td>
                  <Td>
                    {r.matchedMaterial && <Link className="text-navy hover:underline" href={`/materials/${r.matchedMaterial.id}`}>{r.matchedMaterial.code}</Link>}
                    {r.matchReason && <div className="text-[11px] text-slate-500">{r.matchReason}</div>}
                    {r.resultMaterial && <div className="text-emerald-700">→ <Link className="hover:underline" href={`/materials/${r.resultMaterial.id}`}>{r.resultMaterial.code}</Link></div>}
                  </Td>
                  <Td>
                    {r.isGroup ? <span className="font-normal text-slate-400">Nhóm</span> : draft ? (
                      <Select className="h-8 w-44 text-xs" aria-label={`Xử lý dòng ${r.rowNumber}`} value={d} onChange={(e) => setDecisions((x) => ({ ...x, [r.rowNumber]: e.target.value as Decision }))}>
                        <option value="CREATE_NEW">{DECISION_LABEL.CREATE_NEW}</option>
                        {r.matchedMaterialId && <option value="LINK_EXISTING">{DECISION_LABEL.LINK_EXISTING}</option>}
                        <option value="SKIP">{DECISION_LABEL.SKIP}</option>
                      </Select>
                    ) : DECISION_LABEL[r.decision]}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>

      {draft && (
        <Card>
          <CardHeader><CardTitle>Bước 2/2 – Tùy chọn ghi vào thư viện</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm md:grid-cols-4">
            <label className="flex items-center gap-2 md:col-span-4"><input type="checkbox" checked={opt.recordPurchasePrices} onChange={set('recordPurchasePrices')} /> Ghi <b>đơn giá nhập</b> thành báo giá nhà cung cấp (giá vốn)</label>
            {opt.recordPurchasePrices && (
              <>
                <Field label="Nhà cung cấp">
                  <Select value={opt.supplierId} onChange={set('supplierId')}>
                    <option value="">— Không ghi NCC —</option>
                    {suppliers.data?.map((x) => <option key={x.id} value={x.id}>{x.code} – {x.name}</option>)}
                  </Select>
                </Field>
                <Field label="Ngày áp dụng giá"><Input type="date" value={opt.quoteDate} onChange={set('quoteDate')} /></Field>
                <Field label="Cơ sở giá vốn">
                  <Select value={opt.costBasis} onChange={set('costBasis')}>{COST_BASES.map((c) => <option key={c} value={c}>{COST_BASIS_LABELS[c]}</option>)}</Select>
                </Field>
                <div>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={opt.priceIncludesVat} onChange={set('priceIncludesVat')} /> Giá nhập trong file đã gồm VAT</label>
                  <Field label="Thuế suất VAT (%)" error={vatMissing ? 'Cần nhập thuế suất' : undefined}><Input value={opt.vatPercent} onChange={set('vatPercent')} placeholder="vd. 8" /></Field>
                </div>
              </>
            )}
            <label className="flex items-center gap-2 md:col-span-4"><input type="checkbox" checked={opt.recordReferencePrices} onChange={set('recordReferencePrices')} /> Ghi giá bán / giá thị trường / giá đã thầu vào lịch sử dạng <b>tham khảo</b> (không phải giá vốn)</label>
            <Field label="Nhóm vật tư cho vật tư tạo mới">
              <Select value={opt.categoryId} onChange={set('categoryId')}>
                <option value="">— Chưa phân nhóm —</option>
                {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
              </Select>
            </Field>
            <div className="flex items-end justify-end gap-2 md:col-span-3">
              <Button variant="outline" disabled={cancel.isPending} onClick={() => cancel.mutate()}>Hủy phiên import</Button>
              <Button variant="accent" disabled={vatMissing} onClick={() => setConfirming(true)}>Xác nhận import…</Button>
            </div>
            {cancel.error && <ErrorBox error={cancel.error} className="md:col-span-4" />}
          </CardContent>
        </Card>
      )}

      <Dialog open={confirming} onClose={() => setConfirming(false)} title="Xác nhận ghi vào thư viện">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Tạo mới <b>{counts.CREATE_NEW}</b> vật tư</li>
          <li>Liên kết <b>{counts.LINK_EXISTING}</b> vật tư có sẵn (không ghi đè thông tin vật tư)</li>
          <li>Bỏ qua <b>{counts.SKIP}</b> dòng</li>
          <li>{opt.recordPurchasePrices ? `Ghi đơn giá nhập thành báo giá, cơ sở: ${COST_BASIS_LABELS[opt.costBasis as keyof typeof COST_BASIS_LABELS]}${opt.priceIncludesVat ? `, đã gồm VAT ${opt.vatPercent}%` : ''}` : 'Không ghi giá nhập'}</li>
        </ul>
        <p className="mt-2 text-xs text-slate-500">Ô lỗi (#REF!, #DIV/0!...) không bao giờ được ghi thành số tiền. Lịch sử giá chỉ ghi thêm, không ghi đè.</p>
        {confirm.error && <ErrorBox error={confirm.error} className="mt-3" />}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirming(false)}>Quay lại</Button>
          <Button variant="accent" disabled={confirm.isPending} onClick={() => confirm.mutate()}>{confirm.isPending ? 'Đang ghi...' : 'Xác nhận'}</Button>
        </div>
      </Dialog>
    </div>
  );
}
