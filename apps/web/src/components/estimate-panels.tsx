'use client';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, Pencil, Trash2 } from 'lucide-react';
import {
  BOQ_ITEM_TYPES, CONTINGENCY_BASES, COST_CATEGORY_LABELS, COST_RATE_BASES, DIRECT_COST_CATEGORIES, INDIRECT_COST_CATEGORIES,
} from '@sati/shared-types';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { ExportButtons } from '@/components/export-buttons';
import { formatDateTime, formatNumber, formatVnd, parseVndInput, percentToRate, rateToPercent } from '@/lib/format';
import type { CustomerEstimate, Estimate, EstimateLine, GroupFinance, ProjectCost, TaxRate } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { Table, Td, Th } from '@/components/ui/table';
import { cn } from '@/lib/utils';

export const pct = (r: string | null | undefined) => (r === null || r === undefined ? '—' : `${rateToPercent(r)}%`);
const base = (projectId: string) => `/projects/${projectId}/estimate`;
const MARGIN_SOURCE: Record<string, string> = { CATEGORY: 'Nhóm', DISCIPLINE: 'Bộ môn', PROJECT: 'Dự án', MANUAL_PRICE: 'Giá nhập tay', NONE: 'Chưa có' };
const TAX_SOURCE: Record<string, string> = { LINE: 'Theo dòng', CATEGORY: 'Theo nhóm', DISCIPLINE: 'Theo bộ môn', ITEM_TYPE: 'Theo loại dòng' };

export function useTaxRates() {
  return useQuery({ queryKey: ['tax-rates'], queryFn: () => api<TaxRate[]>('/tax-rates') });
}
const taxLabel = (t: TaxRate) => `${t.code} – ${t.name}`;

/** Ô nhập % lưu khi rời ô / Enter. Rỗng = xóa. */
function PercentCell({ value, onCommit, label, disabled }: { value: string | null; onCommit: (rate: string | null) => void; label: string; disabled?: boolean }) {
  const [v, setV] = useState(value ? rateToPercent(value) : '');
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setV(value ? rateToPercent(value) : ''), [value]);
  const commit = () => {
    const current = value ? rateToPercent(value) : '';
    if (v.trim() === current) return;
    if (!v.trim()) return onCommit(null);
    const r = percentToRate(v);
    if (!r || Number(r) >= 1) return setErr('0 – <100');
    setErr(null);
    onCommit(r);
  };
  return (
    <div className="flex items-center gap-1">
      <Input aria-label={label} className={cn('h-8 w-20 text-right', err && 'border-red-400')} value={v} disabled={disabled}
        onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} />
      <span className="text-xs text-slate-500">%</span>
      {err && <span className="text-[11px] text-red-600">{err}</span>}
    </div>
  );
}

// ───────── Cấu hình chung ─────────
export function SettingsPanel({ e, onSaved }: { e: Estimate; onSaved: () => void }) {
  const s = e.settings;
  const init = () => ({
    targetMargin: rateToPercent(s.targetMargin), discountRate: rateToPercent(s.discountRate), discountAmount: s.discountAmount ?? '',
    contingencyMode: s.contingencyMode, contingencyRate: rateToPercent(s.contingencyRate), contingencyAmount: s.contingencyAmount ?? '',
    contingencyBase: s.contingencyBase ?? '', contingencyNote: s.contingencyNote ?? '', note: s.note ?? '',
  });
  const [f, setF] = useState(init);
  const [localErr, setLocalErr] = useState<string | null>(null);
  useEffect(() => setF(init()), [e.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof typeof f) => (ev: { target: { value: string } }) => setF({ ...f, [k]: ev.target.value });
  const save = useMutation({
    mutationFn: (body: unknown) => api(`${base(e.projectId)}/settings`, { method: 'PUT', json: body }),
    onSuccess: onSaved,
  });
  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const toRate = (x: string) => (x.trim() ? percentToRate(x) : null);
    const tm = toRate(f.targetMargin);
    if (f.targetMargin.trim() && (!tm || Number(tm) >= 1)) return setLocalErr('Margin mục tiêu phải từ 0% đến dưới 100%');
    if (f.contingencyMode !== 'NONE' && !f.contingencyNote.trim()) return setLocalErr('Dự phòng phải ghi cơ sở/lý do (người dùng xác nhận, không áp mặc định)');
    setLocalErr(null);
    save.mutate({
      expectedVersion: e.version, targetMargin: tm, discountRate: toRate(f.discountRate), discountAmount: f.discountAmount ? parseVndInput(f.discountAmount) : null,
      contingencyMode: f.contingencyMode, contingencyRate: f.contingencyMode === 'RATE' ? toRate(f.contingencyRate) : null,
      contingencyAmount: f.contingencyMode === 'AMOUNT' ? parseVndInput(f.contingencyAmount) : null,
      contingencyBase: f.contingencyMode === 'RATE' ? f.contingencyBase || null : null, contingencyNote: f.contingencyNote || null, note: f.note || null,
    });
  };
  return (
    <Card>
      <CardHeader><CardTitle>Margin mục tiêu, chiết khấu, dự phòng</CardTitle></CardHeader>
      <CardContent>
        <form className="grid gap-3 md:grid-cols-3" onSubmit={submit}>
          <Field label="Margin mục tiêu của dự án (%)" hint="Giá bán = Giá thành / (1 − M). Không có giá trị mặc định.">
            <Input aria-label="Margin mục tiêu" value={f.targetMargin} onChange={set('targetMargin')} placeholder="ví dụ 20" />
          </Field>
          <Field label="Chiết khấu cho khách (%)"><Input aria-label="Chiết khấu %" value={f.discountRate} onChange={set('discountRate')} /></Field>
          <Field label="Giảm giá toàn dự án (đồng)"><Input aria-label="Giảm giá" value={f.discountAmount} onChange={set('discountAmount')} /></Field>
          <Field label="Dự phòng">
            <Select aria-label="Cách tính dự phòng" value={f.contingencyMode} onChange={set('contingencyMode')}>
              <option value="NONE">Không tính</option><option value="RATE">Theo tỷ lệ %</option><option value="AMOUNT">Số tiền cố định</option>
            </Select>
          </Field>
          {f.contingencyMode === 'RATE' && (
            <>
              <Field label="Tỷ lệ dự phòng (%)"><Input aria-label="Tỷ lệ dự phòng" value={f.contingencyRate} onChange={set('contingencyRate')} /></Field>
              <Field label="Cơ sở tính">
                <Select aria-label="Cơ sở dự phòng" value={f.contingencyBase} onChange={set('contingencyBase')}>
                  <option value="">— Chọn —</option>
                  {Object.entries(CONTINGENCY_BASES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </Field>
            </>
          )}
          {f.contingencyMode === 'AMOUNT' && <Field label="Số tiền dự phòng (đồng)"><Input aria-label="Số tiền dự phòng" value={f.contingencyAmount} onChange={set('contingencyAmount')} /></Field>}
          {f.contingencyMode !== 'NONE' && (
            <Field label="Cơ sở / lý do dự phòng (bắt buộc)" className="md:col-span-3">
              <Input aria-label="Lý do dự phòng" value={f.contingencyNote} onChange={set('contingencyNote')} placeholder="ví dụ: rủi ro trượt giá thép – đã kiểm tra không trùng hệ số hao hụt trong BOQ" />
            </Field>
          )}
          <Field label="Ghi chú dự toán" className="md:col-span-3"><Textarea aria-label="Ghi chú dự toán" value={f.note} onChange={set('note')} className="min-h-[50px]" /></Field>
          <div className="md:col-span-3 space-y-2">
            {localErr && <ErrorBox error={new Error(localErr)} />}
            {save.error && <ErrorBox error={save.error} />}
            <Button type="submit" disabled={save.isPending}>Lưu cấu hình</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function MarginRulesPanel({ e, onSaved }: { e: Estimate; onSaved: () => void }) {
  const save = useMutation({
    mutationFn: (body: unknown) => api(`${base(e.projectId)}/margin-rules`, { method: 'PUT', json: body }),
    onSuccess: onSaved,
  });
  const rule = (scope: string, id: string) => e.marginRules.find((r) => r.scope === scope && r.targetId === id)?.margin ?? null;
  return (
    <Card>
      <CardHeader><CardTitle>Margin theo bộ môn / nhóm</CardTitle><span className="text-xs text-slate-500">Ưu tiên: nhóm → bộ môn → dự án. Để trống = dùng mức trên.</span></CardHeader>
      {save.error && <ErrorBox error={save.error} className="m-3" />}
      <Table>
        <thead><tr><Th>Bộ môn / nhóm</Th><Th>Margin</Th><Th className="text-right">Margin thực tế</Th></tr></thead>
        <tbody>
          {e.disciplines.map((d) => (
            <FragmentRows key={d.id}>
              <tr className="bg-slate-50/60">
                <Td className="font-semibold text-navy">{d.name}</Td>
                <Td><PercentCell label={`Margin bộ môn ${d.name}`} value={rule('DISCIPLINE', d.id)} disabled={save.isPending} onCommit={(m) => save.mutate({ scope: 'DISCIPLINE', targetId: d.id, margin: m })} /></Td>
                <Td className="num text-right">{pct(e.result.byDiscipline[d.id]?.actualMargin)}</Td>
              </tr>
              {e.categories.filter((c) => c.disciplineId === d.id).map((c) => (
                <tr key={c.id}>
                  <Td className="pl-8">{c.code} · {c.name}</Td>
                  <Td><PercentCell label={`Margin nhóm ${c.name}`} value={rule('CATEGORY', c.id)} disabled={save.isPending} onCommit={(m) => save.mutate({ scope: 'CATEGORY', targetId: c.id, margin: m })} /></Td>
                  <Td className="num text-right">{pct(e.result.byCategory[c.id]?.actualMargin)}</Td>
                </tr>
              ))}
            </FragmentRows>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}
function FragmentRows({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export function TaxRulesPanel({ e, onSaved }: { e: Estimate; onSaved: () => void }) {
  const rates = useTaxRates();
  const save = useMutation({ mutationFn: (body: unknown) => api(`${base(e.projectId)}/tax-rules`, { method: 'PUT', json: body }), onSuccess: onSaved });
  const value = (scope: string, key: string) => e.taxRules.find((r) => r.scope === scope && r.targetKey === key)?.taxRateId ?? '';
  const active = rates.data?.filter((t) => t.isActive) ?? [];
  const sel = (scope: string, key: string, label: string) => (
    <Select aria-label={label} className="h-8 max-w-xs" value={value(scope, key)} disabled={save.isPending}
      onChange={(ev) => save.mutate({ scope, targetKey: key, taxRateId: ev.target.value || null })}>
      <option value="">— Chưa cấu hình —</option>
      {active.map((t) => <option key={t.id} value={t.id}>{taxLabel(t)}</option>)}
    </Select>
  );
  return (
    <Card>
      <CardHeader><CardTitle>Thuế VAT đầu ra</CardTitle><span className="text-xs text-slate-500">Ưu tiên: dòng → nhóm → bộ môn → loại dòng. Không có thuế suất mặc định.</span></CardHeader>
      <CardContent className="space-y-4">
        {rates.data && active.length === 0 && (
          <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">Chưa có thuế suất nào. Khai báo thuế suất tại <a className="underline" href="/settings">Cài đặt hệ thống → Thuế suất VAT</a>.</p>
        )}
        {save.error && <ErrorBox error={save.error} />}
        <div>
          <div className="mb-1 text-xs font-semibold text-slate-600">Theo loại dòng</div>
          <div className="grid gap-2 md:grid-cols-2">
            {Object.entries(BOQ_ITEM_TYPES).map(([k, v]) => <div key={k} className="flex items-center justify-between gap-2 text-sm"><span>{v}</span>{sel('ITEM_TYPE', k, `VAT loại ${v}`)}</div>)}
          </div>
        </div>
        <div>
          <div className="mb-1 text-xs font-semibold text-slate-600">Theo bộ môn / nhóm (ghi đè loại dòng)</div>
          <div className="space-y-1">
            {e.disciplines.map((d) => (
              <div key={d.id}>
                <div className="flex items-center justify-between gap-2 text-sm font-medium">{d.name}{sel('DISCIPLINE', d.id, `VAT bộ môn ${d.name}`)}</div>
                {e.categories.filter((c) => c.disciplineId === d.id).map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 pl-6 text-sm">{c.code} · {c.name}{sel('CATEGORY', c.id, `VAT nhóm ${c.name}`)}</div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ───────── Chi phí trực tiếp ngoài BOQ / gián tiếp ─────────
export function CostsPanel({ e, onSaved }: { e: Estimate; onSaved: () => void }) {
  const [edit, setEdit] = useState<ProjectCost | 'new-DIRECT' | 'new-INDIRECT' | null>(null);
  const [del, setDel] = useState<ProjectCost | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => api(`${base(e.projectId)}/costs/${id}`, { method: 'DELETE' }),
    onSuccess: () => { setDel(null); onSaved(); },
  });
  const r = e.result;
  const section = (kind: 'DIRECT' | 'INDIRECT') => {
    const rows = e.costs.filter((c) => c.kind === kind);
    return (
      <Card key={kind}>
        <CardHeader>
          <CardTitle>{kind === 'DIRECT' ? 'Chi phí trực tiếp ngoài BOQ' : 'Chi phí gián tiếp'}</CardTitle>
          <Button size="sm" variant="outline" onClick={() => setEdit(`new-${kind}`)}>+ Thêm khoản {kind === 'DIRECT' ? 'trực tiếp' : 'gián tiếp'}</Button>
        </CardHeader>
        {rows.length === 0 ? <Empty>Chưa có khoản nào.</Empty> : (
          <Table>
            <thead><tr><Th>Loại</Th><Th>Tên khoản</Th>{kind === 'DIRECT' && <Th>Bộ môn</Th>}<Th>Cách tính</Th><Th className="text-right">Thành tiền</Th><Th>Ghi chú</Th><Th /></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <Td className="text-xs">{COST_CATEGORY_LABELS[c.category] ?? c.category}</Td>
                  <Td className="font-medium">{c.name}</Td>
                  {kind === 'DIRECT' && <Td className="text-xs">{e.disciplines.find((d) => d.id === c.disciplineId)?.name ?? 'Toàn dự án'}</Td>}
                  <Td className="text-xs">{c.mode === 'AMOUNT' ? 'Số tiền' : `${pct(c.rate)} × ${COST_RATE_BASES[c.base as keyof typeof COST_RATE_BASES] ?? ''}`}</Td>
                  <Td className="num text-right">{formatVnd(c.computedAmount)}</Td>
                  <Td className="text-xs text-slate-500">{c.note}</Td>
                  <Td className="whitespace-nowrap text-right">
                    <button className="p-1 text-slate-500 hover:text-navy" aria-label={`Sửa ${c.name}`} onClick={() => setEdit(c)}><Pencil className="h-4 w-4" /></button>
                    <button className="p-1 text-slate-500 hover:text-red-600" aria-label={`Xóa ${c.name}`} onClick={() => setDel(c)}><Trash2 className="h-4 w-4" /></button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    );
  };
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="grid gap-3 p-4 text-sm md:grid-cols-6">
          <KV label="Giá vốn BOQ" value={formatVnd(r.boqDirect)} />
          <KV label="Trực tiếp ngoài BOQ" value={formatVnd(r.extraDirect)} />
          <KV label="Tổng trực tiếp" value={formatVnd(r.directTotal)} />
          <KV label="Gián tiếp" value={formatVnd(r.indirectTotal)} />
          <KV label="Dự phòng" value={formatVnd(r.contingency)} />
          <KV label="Tổng giá thành" value={formatVnd(r.totalCost)} strong />
        </CardContent>
      </Card>
      {section('DIRECT')}
      {section('INDIRECT')}
      <p className="text-xs text-slate-500">Chi phí ngoài BOQ được phân bổ vào từng dòng theo tỷ trọng giá vốn trực tiếp (khoản gắn bộ môn chỉ phân bổ cho dòng thuộc bộ môn đó). Không có tỷ lệ chi phí mặc định.</p>
      {edit && <CostDialog e={e} cost={typeof edit === 'string' ? null : edit} kind={typeof edit === 'string' ? (edit === 'new-DIRECT' ? 'DIRECT' : 'INDIRECT') : edit.kind} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); onSaved(); }} />}
      <Dialog open={!!del} onClose={() => setDel(null)} title="Xóa khoản chi phí?">
        <p className="text-sm">Xóa khoản <b>{del?.name}</b> ({formatVnd(del?.computedAmount)}) khỏi dự toán? Lịch sử thay đổi vẫn được lưu và các phiên bản dự toán đã lưu không bị ảnh hưởng.</p>
        {remove.error && <ErrorBox error={remove.error} className="mt-2" />}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDel(null)}>Hủy</Button>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => del && remove.mutate(del.id)}>Xóa</Button>
        </div>
      </Dialog>
    </div>
  );
}

function KV({ label, value, strong }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return <div><div className="text-xs text-slate-500">{label}</div><div className={cn('num', strong && 'font-semibold text-navy')}>{value}</div></div>;
}

function CostDialog({ e, cost, kind, onClose, onSaved }: { e: Estimate; cost: ProjectCost | null; kind: 'DIRECT' | 'INDIRECT'; onClose: () => void; onSaved: () => void }) {
  const cats = kind === 'DIRECT' ? DIRECT_COST_CATEGORIES : INDIRECT_COST_CATEGORIES;
  const [f, setF] = useState({
    category: cost?.category ?? Object.keys(cats)[0], name: cost?.name ?? '', disciplineId: cost?.disciplineId ?? '', mode: cost?.mode ?? 'AMOUNT',
    amount: cost?.amount ?? '', rate: rateToPercent(cost?.rate), base: cost?.base ?? (kind === 'DIRECT' ? 'BOQ_DIRECT' : ''), note: cost?.note ?? '',
  });
  const set = (k: keyof typeof f) => (ev: { target: { value: string } }) => setF({ ...f, [k]: ev.target.value });
  const save = useMutation({
    mutationFn: () => {
      const body = {
        kind, category: f.category, name: f.name, disciplineId: kind === 'DIRECT' ? f.disciplineId || null : null, mode: f.mode,
        amount: f.mode === 'AMOUNT' ? parseVndInput(f.amount) || null : null, rate: f.mode === 'RATE' ? percentToRate(f.rate) || null : null,
        base: f.mode === 'RATE' ? f.base || null : null, note: f.note,
      };
      return cost ? api(`${base(e.projectId)}/costs/${cost.id}`, { method: 'PUT', json: body }) : api(`${base(e.projectId)}/costs`, { method: 'POST', json: body });
    },
    onSuccess: onSaved,
  });
  return (
    <Dialog open onClose={onClose} title={`${cost ? 'Sửa' : 'Thêm'} khoản chi phí ${kind === 'DIRECT' ? 'trực tiếp' : 'gián tiếp'}`}>
      <form className="space-y-3" onSubmit={(ev) => { ev.preventDefault(); save.mutate(); }}>
        <Field label="Loại chi phí">
          <Select aria-label="Loại chi phí" value={f.category} onChange={set('category')}>{Object.entries(cats).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        </Field>
        <Field label="Tên khoản"><Input aria-label="Tên khoản" value={f.name} onChange={set('name')} required /></Field>
        {kind === 'DIRECT' && (
          <Field label="Phân bổ cho" hint="Chọn bộ môn nếu khoản này chỉ thuộc một bộ môn">
            <Select aria-label="Phân bổ cho" value={f.disciplineId} onChange={set('disciplineId')}>
              <option value="">Toàn dự án</option>{e.disciplines.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Cách tính">
          <Select aria-label="Cách tính" value={f.mode} onChange={set('mode')}><option value="AMOUNT">Số tiền</option><option value="RATE">Tỷ lệ %</option></Select>
        </Field>
        {f.mode === 'AMOUNT' ? (
          <Field label="Số tiền (đồng)"><Input aria-label="Số tiền" value={f.amount} onChange={set('amount')} /></Field>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tỷ lệ (%)"><Input aria-label="Tỷ lệ" value={f.rate} onChange={set('rate')} /></Field>
            <Field label="Cơ sở tính">
              <Select aria-label="Cơ sở tính" value={f.base} onChange={set('base')}>
                <option value="">— Chọn —</option>
                {Object.entries(COST_RATE_BASES).filter(([k]) => kind === 'INDIRECT' || k === 'BOQ_DIRECT').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
          </div>
        )}
        <Field label="Ghi chú / căn cứ"><Input aria-label="Ghi chú chi phí" value={f.note} onChange={set('note')} /></Field>
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={save.isPending}>Lưu</Button></div>
      </form>
    </Dialog>
  );
}

// ───────── Chi tiết dòng ─────────
export function LinesPanel({ e, onSaved }: { e: Estimate; onSaved: () => void }) {
  const [edit, setEdit] = useState<EstimateLine | null>(null);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const lines = onlyIssues ? e.lines.filter((l) => !l.calc || l.calc.belowTarget || !l.calc.taxConfigured || l.calc.marginSource === 'NONE') : e.lines;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Chi tiết giá thành – giá bán theo dòng</CardTitle>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={onlyIssues} onChange={(ev) => setOnlyIssues(ev.target.checked)} /> Chỉ dòng cần xử lý</label>
      </CardHeader>
      <Table className="text-xs">
        <thead>
          <tr>
            <Th>Mã</Th><Th>Hạng mục</Th><Th>ĐVT</Th><Th className="text-right">SL</Th><Th className="text-right">Giá vốn</Th><Th className="text-right">Phân bổ</Th>
            <Th className="text-right">Giá thành</Th><Th>Margin</Th><Th className="text-right">Đơn giá bán</Th><Th className="text-right">Thành tiền</Th>
            <Th className="text-right">Lợi nhuận</Th><Th className="text-right">Margin TT</Th><Th>VAT</Th><Th />
          </tr>
        </thead>
        <tbody>
          {e.disciplines.map((d) => {
            const cats = e.categories.filter((c) => c.disciplineId === d.id);
            const rows = cats.flatMap((c) => lines.filter((l) => l.categoryId === c.id).map((l) => ({ c, l })));
            if (!rows.length) return null;
            return (
              <FragmentRows key={d.id}>
                <tr className="bg-navy-50/60"><Td colSpan={14} className="font-semibold text-navy">{d.name}</Td></tr>
                {rows.map(({ l }) => {
                  const c = l.calc;
                  return (
                    <tr key={l.boqItemId} className={cn(!c && 'bg-amber-50/50', c?.belowTarget && 'bg-red-50/50')}>
                      <Td className="font-mono">{l.code}</Td>
                      <Td className="max-w-[220px]">{l.name}{!c && <div className="text-[11px] text-amber-700">Chưa đủ SL/giá vốn – chưa tính</div>}{l.overrideNote && <div className="text-[11px] text-slate-500">Lý do giá: {l.overrideNote}</div>}</Td>
                      <Td>{l.unitName}</Td>
                      <Td className="num text-right">{formatNumber(l.quantity)}</Td>
                      <Td className="num text-right">{formatVnd(c?.directCost)}</Td>
                      <Td className="num text-right">{formatVnd(c?.allocatedCost)}</Td>
                      <Td className="num text-right">{formatVnd(c?.fullCost)}</Td>
                      <Td>{c ? <>{pct(c.appliedMargin)}<div className="text-[10px] text-slate-500">{MARGIN_SOURCE[c.marginSource]}</div></> : '—'}</Td>
                      <Td className="num text-right font-medium">{formatVnd(c?.unitSellPrice)}</Td>
                      <Td className="num text-right">{formatVnd(c?.sellAmount)}</Td>
                      <Td className={cn('num text-right', c?.profit?.startsWith('-') && 'text-red-600')}>{formatVnd(c?.profit)}</Td>
                      <Td className={cn('num text-right', c?.belowTarget && 'font-semibold text-red-600')}>{pct(c?.actualMargin)}</Td>
                      <Td>{l.taxCode ? <>{l.taxCode}<div className="text-[10px] text-slate-500">{TAX_SOURCE[l.taxSource ?? ''] ?? ''}</div></> : <span className="text-amber-700">Chưa có</span>}</Td>
                      <Td><button className="p-1 text-slate-500 hover:text-navy" aria-label={`Sửa giá bán ${l.code}`} onClick={() => setEdit(l)}><Pencil className="h-3.5 w-3.5" /></button></Td>
                    </tr>
                  );
                })}
              </FragmentRows>
            );
          })}
        </tbody>
      </Table>
      {lines.length === 0 && <Empty>Không có dòng nào.</Empty>}
      {edit && <LineDialog e={e} line={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); onSaved(); }} />}
    </Card>
  );
}

function LineDialog({ e, line, onClose, onSaved }: { e: Estimate; line: EstimateLine; onClose: () => void; onSaved: () => void }) {
  const rates = useTaxRates();
  const [price, setPrice] = useState(line.overrideUnitSellPrice ?? '');
  const [note, setNote] = useState(line.overrideNote ?? '');
  const [tax, setTax] = useState(line.overrideTaxRateId ?? '');
  const [localErr, setLocalErr] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (body: unknown) => api(`${base(e.projectId)}/lines`, { method: 'PUT', json: body }),
    onSuccess: onSaved,
  });
  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const p = price ? parseVndInput(price) : null;
    if (p && !/^\d+$/.test(p)) return setLocalErr('Đơn giá bán là số nguyên (đồng)');
    if (p && !note.trim()) return setLocalErr('Nhập lý do khi nhập tay đơn giá bán');
    setLocalErr(null);
    save.mutate({ boqItemId: line.boqItemId, unitSellPrice: p, taxRateId: tax || null, note: note || null });
  };
  return (
    <Dialog open onClose={onClose} title={`Giá bán / VAT dòng ${line.code}`}>
      <form className="space-y-3" onSubmit={submit}>
        <p className="text-sm">{line.name}</p>
        <div className="grid grid-cols-2 gap-2 rounded-md bg-slate-50 p-2 text-xs">
          <span>Giá thành / đơn vị:</span><span className="num text-right">{line.calc && line.quantity ? formatVnd(divRound(line.calc.fullCost, line.quantity)) : '—'}</span>
          <span>Đơn giá theo margin:</span><span className="num text-right">{line.calc?.marginSource !== 'MANUAL_PRICE' ? formatVnd(line.calc?.unitSellPrice) : 'đang dùng giá nhập tay'}</span>
        </div>
        <Field label="Đơn giá bán nhập tay (đồng)" hint="Để trống = tính theo margin. Giá nhập tay sẽ được cảnh báo nếu margin thấp hơn mục tiêu.">
          <Input aria-label="Đơn giá bán nhập tay" value={price} onChange={(ev) => setPrice(ev.target.value)} />
        </Field>
        <Field label="Lý do / căn cứ giá"><Input aria-label="Lý do giá" value={note} onChange={(ev) => setNote(ev.target.value)} /></Field>
        <Field label="Thuế VAT riêng cho dòng" hint="Để trống = theo nhóm / bộ môn / loại dòng">
          <Select aria-label="VAT riêng" value={tax} onChange={(ev) => setTax(ev.target.value)}>
            <option value="">— Theo cấu hình chung —</option>
            {rates.data?.filter((t) => t.isActive || t.id === tax).map((t) => <option key={t.id} value={t.id}>{taxLabel(t)}</option>)}
          </Select>
        </Field>
        {localErr && <ErrorBox error={new Error(localErr)} />}
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={save.isPending}>Lưu</Button></div>
      </form>
    </Dialog>
  );
}
/** Chỉ để hiển thị tham khảo (giá thành/đơn vị); không dùng để tính tiền. */
function divRound(a: string, b: string) {
  const n = Number(a) / Number(b);
  return Number.isFinite(n) ? String(Math.round(n)) : null;
}

// ───────── Báo cáo lợi nhuận nội bộ ─────────
export function ProfitPanel({ e }: { e: Estimate }) {
  const r = e.result;
  const discName = new Map(e.disciplines.map((d) => [d.id, d.name]));
  const catName = new Map(e.categories.map((c) => [c.id, `${c.code} · ${c.name}`]));
  const table = (title: string, data: Record<string, GroupFinance>, name: (k: string) => string) => (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <GroupTable data={data} name={name} />
    </Card>
  );
  return (
    <div className="space-y-4">
      <p className="rounded-md bg-navy-50 p-3 text-xs text-navy">Báo cáo nội bộ – chứa giá vốn và lợi nhuận. Không gửi cho khách hàng (dùng tab “Bản khách hàng”).</p>
      {table('Theo bộ môn', r.byDiscipline, (k) => discName.get(k) ?? k)}
      {table('Theo nhóm hạng mục', r.byCategory, (k) => catName.get(k) ?? k)}
      {table('Theo loại chi phí (loại dòng)', r.byItemType, (k) => BOQ_ITEM_TYPES[k as keyof typeof BOQ_ITEM_TYPES] ?? k)}
      {table('Theo nhà cung cấp', r.bySupplier, (k) => (k === '' || k === '__NONE__' ? 'Không gắn nhà cung cấp' : k))}
    </div>
  );
}
function GroupTable({ data, name }: { data: Record<string, GroupFinance>; name: (k: string) => string }) {
  const rows = Object.entries(data);
  if (!rows.length) return <Empty>Chưa có dữ liệu.</Empty>;
  return (
    <Table>
      <thead><tr><Th>Nhóm</Th><Th className="text-right">Số dòng</Th><Th className="text-right">Giá vốn trực tiếp</Th><Th className="text-right">Giá thành</Th><Th className="text-right">Tỷ trọng giá thành</Th><Th className="text-right">Giá bán (sau CK)</Th><Th className="text-right">Lợi nhuận</Th><Th className="text-right">Margin</Th><Th className="text-right">Mục tiêu</Th></tr></thead>
      <tbody>
        {rows.map(([k, g]) => {
          const low = g.actualMargin !== null && g.targetMargin !== null && Number(g.actualMargin) + 0.0005 < Number(g.targetMargin);
          return (
            <tr key={k}>
              <Td>{name(k)}</Td><Td className="num text-right">{g.lines}</Td>
              <Td className="num text-right">{formatVnd(g.directCost)}</Td><Td className="num text-right">{formatVnd(g.fullCost)}</Td>
              <Td className="num text-right">{pct(g.costShare)}</Td><Td className="num text-right">{formatVnd(g.netAmount)}</Td>
              <Td className={cn('num text-right', g.profit.startsWith('-') && 'text-red-600')}>{formatVnd(g.profit)}</Td>
              <Td className={cn('num text-right', low && 'font-semibold text-red-600')}>{pct(g.actualMargin)}</Td>
              <Td className="num text-right">{pct(g.targetMargin)}</Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

// ───────── Bản khách hàng ─────────
export function CustomerPanel({ projectId, version }: { projectId: string; version: number }) {
  const q = useQuery({ queryKey: ['estimate-customer', projectId, version], queryFn: () => api<CustomerEstimate>(`${base(projectId)}/customer`) });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  const c = q.data!;
  return (
    <Card>
      <CardHeader><CardTitle>Bản giá dành cho khách hàng – {c.project.code} {c.project.name}</CardTitle><Badge tone="green">Không chứa giá vốn / lợi nhuận</Badge></CardHeader>
      {c.notes.length > 0 && <div className="m-3 space-y-1 rounded-md bg-amber-50 p-3 text-xs text-amber-800">{c.notes.map((n) => <div key={n}>{n}</div>)}</div>}
      <Table className="text-xs" data-testid="customer-table">
        <thead><tr><Th>STT</Th><Th>Hạng mục</Th><Th>Thương hiệu / Model</Th><Th>ĐVT</Th><Th className="text-right">Số lượng</Th><Th className="text-right">Đơn giá</Th><Th className="text-right">Thành tiền</Th><Th>Thuế</Th></tr></thead>
        <tbody>
          {c.disciplines.map((d) => {
            const rows = c.lines.filter((l) => l.disciplineId === d.id);
            if (!rows.length) return null;
            return (
              <FragmentRows key={d.id}>
                <tr className="bg-slate-50"><Td colSpan={6} className="font-semibold">{d.name}</Td><Td className="num text-right font-semibold">{formatVnd(c.byDiscipline[d.id])}</Td><Td /></tr>
                {rows.map((l) => (
                  <tr key={l.no}>
                    <Td>{l.no}</Td><Td>{l.name}{l.description && <div className="text-[11px] text-slate-500">{l.description}</div>}</Td>
                    <Td>{[l.brand, l.model, l.origin].filter(Boolean).join(' / ')}</Td><Td>{l.unitName}</Td>
                    <Td className="num text-right">{formatNumber(l.quantity)}</Td><Td className="num text-right">{formatVnd(l.unitPrice)}</Td>
                    <Td className="num text-right">{formatVnd(l.amount)}</Td><Td>{l.taxCode ?? '—'}</Td>
                  </tr>
                ))}
              </FragmentRows>
            );
          })}
        </tbody>
      </Table>
      <CardContent className="ml-auto max-w-md space-y-1 text-sm">
        <Row label="Cộng" value={formatVnd(c.totals.subtotal)} />
        {c.totals.discount !== '0' && <Row label="Chiết khấu / giảm giá" value={`-${formatVnd(c.totals.discount)}`} />}
        <Row label="Giá trị sau chiết khấu" value={formatVnd(c.totals.afterDiscount)} />
        {c.totals.vatByRate.map((v) => <Row key={v.key} label={`Thuế ${v.key}${v.rate !== null ? ` (${pct(v.rate)})` : ''}`} value={formatVnd(v.vat)} />)}
        <Row label="Tổng thanh toán" value={formatVnd(c.totals.totalPayment)} strong />
      </CardContent>
    </Card>
  );
}
function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={cn('flex justify-between', strong && 'border-t pt-1 font-semibold text-navy')}><span>{label}</span><span className="num">{value}</span></div>;
}

// ───────── Phiên bản & duyệt ─────────
/** Xuất dự toán nội bộ theo phiên bản đã lưu; lập báo giá khách hàng từ phiên bản đã duyệt. */
function OutputCard({ e }: { e: Estimate }) {
  const [no, setNo] = useState(String(e.revisions[0].revisionNo));
  const rev = e.revisions.find((r) => String(r.revisionNo) === no) ?? e.revisions[0];
  const approved = rev.approvals[0]?.action === 'APPROVE';
  return (
    <Card>
      <CardHeader><CardTitle>Xuất file và lập báo giá</CardTitle></CardHeader>
      <CardContent className="flex flex-wrap items-start justify-between gap-4">
        <Field label="Phiên bản">
          <Select aria-label="Phiên bản xuất" value={no} onChange={(ev) => setNo(ev.target.value)} className="w-40">
            {e.revisions.map((r) => <option key={r.id} value={r.revisionNo}>R{r.revisionNo}{r.approvals[0]?.action === 'APPROVE' ? ' – đã duyệt' : ''}</option>)}
          </Select>
        </Field>
        <ExportButtons path={`${base(e.projectId)}/export`} body={{ revisionNo: rev.revisionNo }} label="Dự toán nội bộ (có giá vốn)" testId="export-estimate" />
        <div className="flex flex-col items-end gap-1">
          {approved ? <CreateQuotationButton projectId={e.projectId} revisionNo={rev.revisionNo} /> : <span className="text-xs text-slate-500">Chỉ lập báo giá khách hàng từ phiên bản đã duyệt nội bộ.</span>}
        </div>
        <p className="w-full text-xs text-slate-500">File dự toán nội bộ đóng dấu “TÀI LIỆU BẢO MẬT – CHỈ LƯU HÀNH NỘI BỘ”. File gửi khách hàng lập tại trang Báo giá (không có giá vốn, lợi nhuận).</p>
      </CardContent>
    </Card>
  );
}

function CreateQuotationButton({ projectId, revisionNo }: { projectId: string; revisionNo: number }) {
  const router = useRouter();
  const create = useMutation({
    mutationFn: () => api<{ id: string }>('/quotations', { method: 'POST', json: { projectId, estimateRevisionNo: revisionNo } }),
    onSuccess: (q) => router.push(`/quotations/${q.id}`),
  });
  return (
    <>
      <Button size="sm" variant="accent" disabled={create.isPending} onClick={() => create.mutate()}>Tạo báo giá từ R{revisionNo}</Button>
      {create.error && <ErrorBox error={create.error} />}
    </>
  );
}

export function RevisionsPanel({ e, onSaved }: { e: Estimate; onSaved: () => void }) {
  const [note, setNote] = useState('');
  const [reject, setReject] = useState<number | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const create = useMutation({ mutationFn: () => api(`${base(e.projectId)}/revisions`, { method: 'POST', json: { note } }), onSuccess: () => { setNote(''); onSaved(); } });
  const approve = useMutation({
    mutationFn: (body: { revisionNo: number; action: 'APPROVE' | 'REJECT'; note?: string }) => api(`${base(e.projectId)}/approvals`, { method: 'POST', json: body }),
    onSuccess: () => { setReject(null); setRejectNote(''); onSaved(); },
  });
  const latest = e.revisions[0]?.revisionNo;
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Lưu phiên bản dự toán</CardTitle>{e.hasUnsavedChanges ? <Badge tone="amber">Có thay đổi chưa lưu</Badge> : <Badge tone="green">Đã lưu</Badge>}</CardHeader>
        <CardContent className="flex flex-wrap items-end gap-2">
          <Field label="Ghi chú phiên bản" className="min-w-[280px] flex-1"><Input aria-label="Ghi chú phiên bản" value={note} onChange={(ev) => setNote(ev.target.value)} /></Field>
          <Button onClick={() => create.mutate()} disabled={create.isPending}>Lưu phiên bản R{(latest ?? 0) + 1}</Button>
          {create.error && <ErrorBox error={create.error} className="w-full" />}
          <p className="w-full text-xs text-slate-500">Mỗi phiên bản lưu ảnh chụp toàn bộ dự toán; không thể sửa hoặc xóa phiên bản đã lưu.</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Lịch sử phiên bản</CardTitle></CardHeader>
        {approve.error && <ErrorBox error={approve.error} className="m-3" />}
        {e.revisions.length === 0 ? <Empty>Chưa lưu phiên bản nào.</Empty> : (
          <Table>
            <thead><tr><Th>Phiên bản</Th><Th>Thời gian</Th><Th>BOQ</Th><Th className="text-right">Giá thành</Th><Th className="text-right">Giá bán</Th><Th className="text-right">Lợi nhuận</Th><Th className="text-right">Margin</Th><Th className="text-right">Tổng TT</Th><Th>Duyệt</Th><Th /></tr></thead>
            <tbody>
              {e.revisions.map((r) => (
                <tr key={r.id}>
                  <Td className="font-medium">R{r.revisionNo}{r.note && <div className="text-xs text-slate-500">{r.note}</div>}</Td>
                  <Td className="text-xs">{formatDateTime(r.createdAt)}</Td>
                  <Td className="text-xs">{r.boqRevisionNo ? `R${r.boqRevisionNo}` : 'nháp'}</Td>
                  <Td className="num text-right">{formatVnd(r.totalCost)}</Td><Td className="num text-right">{formatVnd(r.sellingPrice)}</Td>
                  <Td className="num text-right">{formatVnd(r.profit)}</Td><Td className="num text-right">{pct(r.actualMargin)}</Td><Td className="num text-right">{formatVnd(r.totalPayment)}</Td>
                  <Td className="text-xs">
                    {r.approvals.map((a) => (
                      <div key={a.id}>{a.action === 'APPROVE' ? <Badge tone="green">Đã duyệt nội bộ</Badge> : <Badge tone="red">Không duyệt</Badge>} {formatDateTime(a.createdAt)}{a.note && ` – ${a.note}`}</div>
                    ))}
                  </Td>
                  <Td className="whitespace-nowrap">
                    {r.revisionNo === latest && (
                      <div className="flex gap-1">
                        <Button size="sm" variant="accent" disabled={approve.isPending} onClick={() => approve.mutate({ revisionNo: r.revisionNo, action: 'APPROVE' })}>Duyệt</Button>
                        <Button size="sm" variant="outline" onClick={() => setReject(r.revisionNo)}>Không duyệt</Button>
                      </div>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {e.revisions.length > 0 && <OutputCard e={e} />}
      <Dialog open={reject !== null} onClose={() => setReject(null)} title={`Không duyệt R${reject}`}>
        <form className="space-y-3" onSubmit={(ev) => { ev.preventDefault(); if (reject) approve.mutate({ revisionNo: reject, action: 'REJECT', note: rejectNote }); }}>
          <Field label="Lý do (bắt buộc)"><Input aria-label="Lý do không duyệt" value={rejectNote} onChange={(ev) => setRejectNote(ev.target.value)} required /></Field>
          {approve.error && <ErrorBox error={approve.error} />}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setReject(null)}>Hủy</Button><Button type="submit" variant="destructive">Xác nhận không duyệt</Button></div>
        </form>
      </Dialog>
    </div>
  );
}

export function WarningsList({ e }: { e: Estimate }) {
  const ws = useMemo(() => e.result.warnings, [e.result.warnings]);
  if (!ws.length) return null;
  const tone = (c: string) => (['NEGATIVE_PROFIT', 'OVER_BUDGET', 'MARGIN_BELOW_TARGET'].includes(c) ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-800');
  return (
    <div className="space-y-1.5" data-testid="estimate-warnings">
      {ws.map((w, i) => (
        <div key={w.code + i} className={cn('flex gap-2 rounded-md border px-3 py-2 text-sm', tone(w.code))}>
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{w.message}</span>
        </div>
      ))}
    </div>
  );
}
