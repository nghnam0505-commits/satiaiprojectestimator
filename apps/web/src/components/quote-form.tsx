'use client';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { COST_BASES, COST_BASIS_LABELS, supplierQuoteSchema, type SupplierQuoteInput } from '@sati/shared-types';
import { api } from '@/lib/api';
import type { LandedCost, Material, SupplierQuote } from '@/lib/types';
import { useSuppliers } from '@/lib/queries';
import { formatVnd, parseVndInput, percentToRate } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { ErrorBox } from '@/components/ui/states';

const today = () => new Date().toISOString().slice(0, 10);

function useDebounced<T>(value: T, ms = 400) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * Nhập báo giá nhà cung cấp. Giá vốn được BACKEND tính (Decimal) và hiển thị từng cấu phần trước khi lưu.
 * Báo giá đã lưu không sửa được – chỉ hủy và tạo mới (giữ lịch sử giá).
 */
export function QuoteForm({ material, onDone }: { material: Material; onDone: (q: SupplierQuote) => void }) {
  const qc = useQueryClient();
  const suppliers = useSuppliers();
  const [f, setF] = useState({
    supplierId: '', quoteDate: today(), validUntil: '', purchasePrice: '', priceIncludesVat: false, vatPercent: '',
    discountMode: '', discountValue: '', shippingPerUnit: '', shippingIncludedInPrice: false, costBasis: 'EX_VAT',
    leadTimeDays: '', warrantyMonths: '', paymentTerms: '', quotedBrand: '', quotedModel: '', quotedOrigin: '', note: '',
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((p) => ({ ...p, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value }));

  const body = useMemo(() => {
    const discountValue = f.discountMode === 'RATE' ? percentToRate(f.discountValue) : parseVndInput(f.discountValue);
    return {
      materialId: material.id, supplierId: f.supplierId, quoteDate: f.quoteDate, validUntil: f.validUntil,
      purchasePrice: parseVndInput(f.purchasePrice), priceIncludesVat: f.priceIncludesVat,
      vatRate: f.vatPercent ? percentToRate(f.vatPercent) || 'x' : '', discountMode: f.discountMode, discountValue,
      shippingPerUnit: parseVndInput(f.shippingPerUnit), shippingIncludedInPrice: f.shippingIncludedInPrice, costBasis: f.costBasis,
      leadTimeDays: f.leadTimeDays, warrantyMonths: f.warrantyMonths, paymentTerms: f.paymentTerms,
      quotedBrand: f.quotedBrand, quotedModel: f.quotedModel, quotedOrigin: f.quotedOrigin, note: f.note,
    };
  }, [f, material.id]);
  const parsed = supplierQuoteSchema.safeParse(body);
  const debounced = useDebounced(parsed.success ? parsed.data : null);
  const preview = useQuery({
    queryKey: ['quote-preview', debounced],
    queryFn: () => api<LandedCost>('/supplier-quotes/preview', { method: 'POST', json: debounced }),
    enabled: !!debounced,
    retry: false,
  });
  const save = useMutation({
    mutationFn: (b: SupplierQuoteInput) => api<SupplierQuote>('/supplier-quotes', { method: 'POST', json: b }),
    onSuccess: (q) => {
      qc.invalidateQueries({ queryKey: ['material', material.id] });
      qc.invalidateQueries({ queryKey: ['materials'] });
      qc.invalidateQueries({ queryKey: ['supplier-comparison', material.id] });
      onDone(q);
    },
  });
  const issues = parsed.success ? [] : parsed.error.issues.filter((i) => body[i.path[0] as keyof typeof body] !== '' || i.path[0] === 'purchasePrice');

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <form
        className="grid gap-3 md:grid-cols-3 lg:col-span-3"
        onSubmit={(e) => { e.preventDefault(); if (parsed.success) save.mutate(parsed.data); }}
      >
        <Field label="Nhà cung cấp" className="md:col-span-2">
          <Select value={f.supplierId} onChange={set('supplierId')}>
            <option value="">— Không ghi NCC —</option>
            {suppliers.data?.map((s) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
          </Select>
        </Field>
        <Field label={`Đơn vị`}><Input value={material.unit.name} disabled /></Field>
        <Field label="Ngày báo giá *"><Input type="date" value={f.quoteDate} onChange={set('quoteDate')} /></Field>
        <Field label="Hiệu lực đến"><Input type="date" value={f.validUntil} onChange={set('validUntil')} /></Field>
        <Field label="Đơn giá NCC báo *" hint="VNĐ / đơn vị"><Input value={f.purchasePrice} onChange={set('purchasePrice')} inputMode="decimal" placeholder="vd. 1.250.000" aria-label="Đơn giá NCC báo" /></Field>
        <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={f.priceIncludesVat} onChange={set('priceIncludesVat')} /> Giá NCC báo đã gồm VAT</label>
        <Field label="Thuế suất VAT (%)" hint="Nhập theo hóa đơn NCC, không mặc định"><Input value={f.vatPercent} onChange={set('vatPercent')} placeholder="vd. 8" aria-label="Thuế suất VAT" /></Field>
        <Field label="Chiết khấu">
          <Select value={f.discountMode} onChange={set('discountMode')}>
            <option value="">Không</option><option value="RATE">Theo %</option><option value="AMOUNT">Số tiền / đơn vị</option>
          </Select>
        </Field>
        <Field label={f.discountMode === 'RATE' ? 'Chiết khấu (%)' : 'Chiết khấu (VNĐ)'}><Input value={f.discountValue} onChange={set('discountValue')} disabled={!f.discountMode} /></Field>
        <Field label="Vận chuyển / đơn vị (VNĐ)"><Input value={f.shippingPerUnit} onChange={set('shippingPerUnit')} /></Field>
        <label className="flex items-center gap-2 text-sm md:col-span-3"><input type="checkbox" checked={f.shippingIncludedInPrice} onChange={set('shippingIncludedInPrice')} /> Giá NCC đã gồm vận chuyển (tránh cộng trùng)</label>
        <Field label="Cơ sở tính giá vốn *" className="md:col-span-3">
          <Select value={f.costBasis} onChange={set('costBasis')}>
            {COST_BASES.map((b) => <option key={b} value={b}>{COST_BASIS_LABELS[b]}</option>)}
          </Select>
        </Field>
        <Field label="Thời gian giao (ngày)"><Input value={f.leadTimeDays} onChange={set('leadTimeDays')} inputMode="numeric" /></Field>
        <Field label="Bảo hành (tháng)"><Input value={f.warrantyMonths} onChange={set('warrantyMonths')} inputMode="numeric" /></Field>
        <Field label="Điều khoản thanh toán"><Input value={f.paymentTerms} onChange={set('paymentTerms')} /></Field>
        <Field label="Thương hiệu NCC chào"><Input value={f.quotedBrand} onChange={set('quotedBrand')} placeholder={material.brand?.name ?? ''} /></Field>
        <Field label="Model NCC chào"><Input value={f.quotedModel} onChange={set('quotedModel')} placeholder={material.model ?? ''} /></Field>
        <Field label="Xuất xứ NCC chào"><Input value={f.quotedOrigin} onChange={set('quotedOrigin')} placeholder={material.origin ?? ''} /></Field>
        <Field label="Ghi chú" className="md:col-span-3"><Textarea rows={2} value={f.note} onChange={set('note')} /></Field>
        {issues.length > 0 && (
          <ul className="text-xs text-red-600 md:col-span-3">{issues.map((i) => <li key={i.path.join('.') + i.message}>• {i.message}</li>)}</ul>
        )}
        {save.error && <ErrorBox error={save.error} className="md:col-span-3" />}
        <div className="flex justify-end md:col-span-3">
          <Button type="submit" variant="accent" disabled={!parsed.success || !!preview.error || save.isPending}>
            {save.isPending ? 'Đang lưu...' : 'Lưu báo giá'}
          </Button>
        </div>
      </form>
      <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm lg:col-span-2" aria-live="polite">
        <div className="mb-2 font-semibold text-navy">Giá vốn tính được</div>
        {!debounced && <p className="text-xs text-slate-500">Nhập đơn giá và ngày báo giá để xem cách tính.</p>}
        {preview.error && <ErrorBox error={preview.error} />}
        {preview.data && !preview.error && (
          <>
            <dl className="grid grid-cols-2 gap-y-1 text-xs">
              <dt>Đơn giá NCC báo</dt><dd className="num text-right">{formatVnd(preview.data.quotedPrice)}</dd>
              <dt>Chiết khấu</dt><dd className="num text-right">−{formatVnd(preview.data.discountPerUnit)}</dd>
              <dt>Giá chưa VAT</dt><dd className="num text-right">{formatVnd(preview.data.priceExVat)}</dd>
              <dt>VAT</dt><dd className="num text-right">{formatVnd(preview.data.vatPerUnit)}</dd>
              <dt>Vận chuyển cộng thêm</dt><dd className="num text-right">{formatVnd(preview.data.shippingPerUnit)}</dd>
            </dl>
            <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 font-semibold">
              <span>Giá vốn / {material.unit.name}</span><span className="num text-navy" data-testid="unit-cost">{formatVnd(preview.data.unitCost)}</span>
            </div>
            <ul className="mt-3 space-y-1 text-xs text-slate-600">{preview.data.explanation.map((e) => <li key={e}>• {e}</li>)}</ul>
          </>
        )}
      </div>
    </div>
  );
}
