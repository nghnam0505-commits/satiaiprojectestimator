'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Pencil } from 'lucide-react';
import { COST_BASIS_LABELS, DISCIPLINES, PRICE_TYPE_LABELS, priceReferenceSchema } from '@sati/shared-types';
import { api } from '@/lib/api';
import type { Material, SupplierComparison, SupplierQuote } from '@/lib/types';
import { formatDate, formatVnd, parseVndInput, rateToPercent } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { MaterialForm } from '@/components/material-form';
import { QuoteForm } from '@/components/quote-form';
import { PriceStatus } from '@/components/price-status';

export default function MaterialDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [addingQuote, setAddingQuote] = useState(false);
  const [addingRef, setAddingRef] = useState(false);
  const [voiding, setVoiding] = useState<SupplierQuote | null>(null);
  const m = useQuery({ queryKey: ['material', id], queryFn: () => api<Material>(`/materials/${id}`) });
  const cmp = useQuery({ queryKey: ['supplier-comparison', id], queryFn: () => api<SupplierComparison>(`/materials/${id}/supplier-comparison`) });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['material', id] });
    qc.invalidateQueries({ queryKey: ['supplier-comparison', id] });
    qc.invalidateQueries({ queryKey: ['materials'] });
  };
  if (m.isLoading) return <Loading />;
  if (m.error) return <ErrorBox error={m.error} />;
  const mat = m.data!;
  const latest = mat.quotes?.find((q) => !q.isVoided) ?? null;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/materials" className="text-xs text-accent hover:underline">← Thư viện vật tư</Link>
          <h1 className="mt-1 text-xl font-semibold text-navy">{mat.name}</h1>
          <p className="text-sm text-slate-500"><span className="font-mono">{mat.code}</span> · {mat.unit.name} · <PriceStatus m={{ ...mat, latestQuote: latest }} /></p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Sửa</Button>
          <Button variant="outline" onClick={() => setAddingRef(true)}>+ Giá tham khảo</Button>
          <Button variant="accent" onClick={() => setAddingQuote(true)}>+ Báo giá NCC</Button>
        </div>
      </div>

      <Card>
        <CardContent className="grid gap-3 text-sm md:grid-cols-4">
          <Info label="Nhóm" value={mat.category ? `${mat.category.code} – ${mat.category.name}` : null} />
          <Info label="Bộ môn" value={mat.disciplineCode ? DISCIPLINES[mat.disciplineCode as keyof typeof DISCIPLINES] ?? mat.disciplineCode : null} />
          <Info label="Thương hiệu" value={mat.brand?.name} />
          <Info label="Model" value={mat.model} />
          <Info label="Xuất xứ" value={mat.origin} />
          <Info label="Trạng thái" value={mat.isActive ? 'Đang sử dụng' : 'Ngừng sử dụng'} />
          <div className="md:col-span-4"><Info label="Thông số kỹ thuật" value={mat.specification} pre /></div>
          {mat.description && <div className="md:col-span-4"><Info label="Mô tả" value={mat.description} pre /></div>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>So sánh nhà cung cấp</CardTitle><span className="text-xs text-slate-500">{cmp.data?.note}</span></CardHeader>
        {cmp.isLoading && <Loading />}
        {cmp.data?.rows.length === 0 && <Empty>Chưa có báo giá hợp lệ.</Empty>}
        {cmp.data && cmp.data.rows.length > 0 && (
          <Table>
            <thead><tr><Th>Nhà cung cấp</Th><Th className="text-right">Giá vốn / {cmp.data.unit}</Th><Th>Cơ sở</Th><Th>Thương hiệu / Model</Th><Th>Xuất xứ</Th><Th>Giao hàng</Th><Th>Thanh toán</Th><Th>Bảo hành</Th><Th>Ngày / Hiệu lực</Th></tr></thead>
            <tbody>
              {cmp.data.rows.map((r, i) => (
                <tr key={r.quoteId} className={i === 0 ? 'bg-emerald-50/50' : ''}>
                  <Td>{r.supplier ? <Link className="text-navy hover:underline" href={`/suppliers/${r.supplier.id}`}>{r.supplier.name}</Link> : <span className="text-slate-400">Không ghi NCC</span>}</Td>
                  <Td className="num text-right font-medium">{formatVnd(r.unitCost)}</Td>
                  <Td className="text-xs">{COST_BASIS_LABELS[r.costBasis]}</Td>
                  <Td className="text-xs">{[r.brand, r.model].filter(Boolean).join(' · ') || '—'}</Td>
                  <Td className="text-xs">{r.origin ?? '—'}</Td>
                  <Td className="text-xs">{r.leadTimeDays != null ? `${r.leadTimeDays} ngày` : '—'}</Td>
                  <Td className="text-xs">{r.paymentTerms ?? '—'}</Td>
                  <Td className="text-xs">{r.warrantyMonths != null ? `${r.warrantyMonths} tháng` : '—'}</Td>
                  <Td className="text-xs">{formatDate(r.quoteDate)}{r.validUntil && <> → {formatDate(r.validUntil)}</>} {r.expired && <Badge tone="amber">Hết hạn</Badge>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader><CardTitle>Báo giá nhà cung cấp</CardTitle><span className="text-xs text-slate-500">Báo giá không sửa được – chỉ hủy (có lý do) và tạo báo giá mới</span></CardHeader>
        {mat.quotes?.length === 0 && <Empty>Chưa có báo giá.</Empty>}
        {mat.quotes && mat.quotes.length > 0 && (
          <Table className="text-xs">
            <thead><tr><Th>Ngày</Th><Th>NCC</Th><Th className="text-right">Đơn giá báo</Th><Th>VAT</Th><Th>Cơ sở giá vốn</Th><Th className="text-right">Giá vốn</Th><Th>Nguồn</Th><Th /></tr></thead>
            <tbody>
              {mat.quotes.map((q) => (
                <tr key={q.id} className={q.isVoided ? 'text-slate-400 line-through' : ''}>
                  <Td>{formatDate(q.quoteDate)}</Td>
                  <Td>{q.supplier?.name ?? '—'}</Td>
                  <Td className="num text-right">{formatVnd(q.purchasePrice)}</Td>
                  <Td>{q.priceIncludesVat ? `Đã gồm ${rateToPercent(q.vatRate)}%` : q.vatRate ? `Chưa gồm (${rateToPercent(q.vatRate)}%)` : 'Chưa gồm'}</Td>
                  <Td>{COST_BASIS_LABELS[q.costBasis]}</Td>
                  <Td className="num text-right font-medium" title={q.costBreakdown?.explanation?.join('\n')}>{formatVnd(q.unitCost)}</Td>
                  <Td>{q.sourceType === 'IMPORT' ? <Badge tone="blue">Import</Badge> : 'Nhập tay'}{q.isVoided && <div className="no-underline">Đã hủy: {q.voidedReason}</div>}</Td>
                  <Td>{!q.isVoided && <Button size="icon" variant="ghost" title="Hủy báo giá" onClick={() => setVoiding(q)}><Ban className="h-4 w-4 text-red-600" /></Button>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader><CardTitle>Lịch sử giá</CardTitle><span className="text-xs text-slate-500">Chỉ ghi thêm, không ghi đè. Giá thị trường / đã thầu / giá bán chỉ để tham khảo, không phải giá vốn.</span></CardHeader>
        {mat.priceHistory?.length === 0 && <Empty>Chưa có lịch sử giá.</Empty>}
        {mat.priceHistory && mat.priceHistory.length > 0 && (
          <Table className="text-xs">
            <thead><tr><Th>Ngày hiệu lực</Th><Th>Loại giá</Th><Th className="text-right">Đơn giá</Th><Th className="text-right">Giá vốn</Th><Th>Nguồn</Th></tr></thead>
            <tbody>
              {mat.priceHistory.map((h) => (
                <tr key={h.id}>
                  <Td>{formatDate(h.effectiveDate)}</Td>
                  <Td><Badge tone={h.priceType === 'PURCHASE' ? 'green' : 'amber'}>{PRICE_TYPE_LABELS[h.priceType]}</Badge></Td>
                  <Td className="num text-right">{formatVnd(h.unitPrice)}</Td>
                  <Td className="num text-right">{h.unitCost ? formatVnd(h.unitCost) : '—'}</Td>
                  <Td className="max-w-md break-words">{h.source}{h.note && <div className="text-slate-400">{h.note}</div>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Dialog open={editing} onClose={() => setEditing(false)} title="Sửa vật tư" className="max-w-3xl">
        <MaterialForm material={mat} onDone={() => { setEditing(false); refresh(); }} />
      </Dialog>
      <Dialog open={addingQuote} onClose={() => setAddingQuote(false)} title={`Báo giá NCC – ${mat.name}`} className="max-w-5xl">
        <QuoteForm material={mat} onDone={() => { setAddingQuote(false); refresh(); }} />
      </Dialog>
      {addingRef && <ReferenceDialog materialId={id} onClose={() => setAddingRef(false)} onDone={() => { setAddingRef(false); refresh(); }} />}
      {voiding && <VoidDialog quote={voiding} onClose={() => setVoiding(null)} onDone={() => { setVoiding(null); refresh(); }} />}
    </div>
  );
}

function Info({ label, value, pre }: { label: string; value?: string | null; pre?: boolean }) {
  return (
    <div>
      <div className="text-xs text-slate-500">{label}</div>
      <div className={pre ? 'whitespace-pre-line' : ''}>{value || '—'}</div>
    </div>
  );
}

function VoidDialog({ quote, onClose, onDone }: { quote: SupplierQuote; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const m = useMutation({ mutationFn: () => api(`/supplier-quotes/${quote.id}/void`, { method: 'POST', json: { reason } }), onSuccess: onDone });
  return (
    <Dialog open onClose={onClose} title="Hủy báo giá">
      <p className="text-sm">Hủy báo giá ngày {formatDate(quote.quoteDate)} – {formatVnd(quote.purchasePrice)}? Báo giá và lịch sử giá vẫn được giữ lại để tra cứu.</p>
      <Field label="Lý do hủy *" className="mt-3"><Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
      {m.error && <ErrorBox error={m.error} className="mt-3" />}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Đóng</Button>
        <Button variant="destructive" disabled={reason.trim().length < 3 || m.isPending} onClick={() => m.mutate()}>Hủy báo giá</Button>
      </div>
    </Dialog>
  );
}

function ReferenceDialog({ materialId, onClose, onDone }: { materialId: string; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ priceType: 'MARKET_REFERENCE', unitPrice: '', effectiveDate: new Date().toISOString().slice(0, 10), source: '', note: '' });
  const body = { ...f, unitPrice: parseVndInput(f.unitPrice) };
  const parsed = priceReferenceSchema.safeParse(body);
  const m = useMutation({ mutationFn: () => api(`/materials/${materialId}/price-references`, { method: 'POST', json: body }), onSuccess: onDone });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  return (
    <Dialog open onClose={onClose} title="Ghi giá tham khảo">
      <p className="mb-3 text-xs text-amber-700">Giá tham khảo KHÔNG được dùng làm giá vốn. Muốn ghi giá vốn, hãy nhập báo giá nhà cung cấp.</p>
      <div className="grid gap-3">
        <Field label="Loại giá">
          <Select value={f.priceType} onChange={set('priceType')}>
            <option value="MARKET_REFERENCE">{PRICE_TYPE_LABELS.MARKET_REFERENCE}</option>
            <option value="AWARDED_BID_REFERENCE">{PRICE_TYPE_LABELS.AWARDED_BID_REFERENCE}</option>
            <option value="SELLING_REFERENCE">{PRICE_TYPE_LABELS.SELLING_REFERENCE}</option>
          </Select>
        </Field>
        <Field label="Đơn giá (VNĐ) *"><Input value={f.unitPrice} onChange={set('unitPrice')} /></Field>
        <Field label="Ngày *"><Input type="date" value={f.effectiveDate} onChange={set('effectiveDate')} /></Field>
        <Field label="Nguồn * (link, tên hồ sơ thầu...)"><Input value={f.source} onChange={set('source')} /></Field>
        <Field label="Ghi chú"><Input value={f.note} onChange={set('note')} /></Field>
      </div>
      {m.error && <ErrorBox error={m.error} className="mt-3" />}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Đóng</Button>
        <Button variant="accent" disabled={!parsed.success || m.isPending} onClick={() => m.mutate()}>Lưu</Button>
      </div>
    </Dialog>
  );
}
