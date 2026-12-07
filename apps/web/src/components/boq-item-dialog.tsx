'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BOQ_COST_SOURCES, BOQ_FORMULA_PARAM_LABELS, BOQ_FORMULA_TYPES, BOQ_ITEM_TYPES } from '@sati/shared-types';
import { api } from '@/lib/api';
import type { BoqCategory, BoqCostSource, BoqFormulaType, BoqItem, BoqItemType, LaborRate, Material, Norm, Paged } from '@/lib/types';
import { formatVnd, parseQty, parseVndInput } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { ErrorBox } from '@/components/ui/states';

/** Thông số của từng công thức – khớp với QUANTITY_FORMULAS của calculation-engine. */
export const FORMULA_PARAMS: Record<BoqFormulaType, string[]> = {
  MANUAL: ['quantity'],
  L_W: ['length', 'width'],
  L_W_H: ['length', 'width', 'height'],
  QTY_X_POSITIONS: ['quantityPerPosition', 'positions'],
  POINTS_X_NORM: ['points', 'normPerPoint'],
  DRAWING: ['quantity'],
};

interface Form {
  categoryId: string; itemType: BoqItemType; materialId: string; materialLabel: string; name: string; description: string;
  brand: string; model: string; origin: string; unitName: string; formulaType: BoqFormulaType; params: Record<string, string>;
  factor: string; factorConfirmed: boolean; drawingRef: string; costSource: BoqCostSource; unitCost: string; costNote: string; note: string; normId: string; laborRateId: string;
}

function initial(categories: BoqCategory[], item?: BoqItem | null, categoryId?: string): Form {
  if (item) {
    return {
      categoryId: item.categoryId, itemType: item.itemType, materialId: item.materialId ?? '', materialLabel: item.material ? `${item.material.code} – ${item.material.name}` : '',
      name: item.name, description: item.description ?? '', brand: item.brand ?? '', model: item.model ?? '', origin: item.origin ?? '', unitName: item.unitName ?? '',
      formulaType: item.formulaType, params: { ...(item.formulaParams ?? {}) }, factor: item.factor ?? '', factorConfirmed: item.factorConfirmed,
      drawingRef: item.sources.filter((s) => s.sourceType === 'DRAWING').pop()?.reference ?? '', costSource: item.costSource,
      unitCost: item.costSource === 'MANUAL' ? (item.unitCost ?? '') : '', costNote: item.costSource === 'MANUAL' ? (item.costNote ?? '') : '', note: item.note ?? '', normId: item.normId ?? '', laborRateId: item.laborRateId ?? '',
    };
  }
  return {
    categoryId: categoryId ?? categories[0]?.id ?? '', itemType: 'MATERIAL', materialId: '', materialLabel: '', name: '', description: '', brand: '', model: '',
    origin: '', unitName: '', formulaType: 'MANUAL', params: {}, factor: '', factorConfirmed: false, drawingRef: '', costSource: 'NONE', unitCost: '', costNote: '', note: '', normId: '', laborRateId: '',
  };
}

/** Hộp thoại thêm / sửa đầy đủ một dòng BOQ (công thức khối lượng, nguồn giá vốn, truy vết bản vẽ). */
export function BoqItemDialog({
  open, onClose, projectId, categories, item, categoryId, onSaved,
}: { open: boolean; onClose: () => void; projectId: string; categories: BoqCategory[]; item?: BoqItem | null; categoryId?: string; onSaved: () => void }) {
  const [f, setF] = useState<Form>(() => initial(categories, item, categoryId));
  const [search, setSearch] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setF(initial(categories, item, categoryId));
      setSearch('');
      setLocalError(null);
    }
  }, [open, item, categoryId, categories]);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  const materials = useQuery({
    queryKey: ['materials', 'boq-picker', search],
    queryFn: () => api<Paged<Material>>(`/materials?search=${encodeURIComponent(search)}&pageSize=10`),
    enabled: open && search.trim().length >= 2,
  });

  const norms = useQuery({
    queryKey: ['norms', 'confirmed'],
    queryFn: () => api<Norm[]>('/norms?confirmedOnly=true'),
    enabled: open && f.formulaType === 'POINTS_X_NORM',
  });

  const laborRates = useQuery({
    queryKey: ['labor-rates', 'confirmed'],
    queryFn: () => api<LaborRate[]>('/labor-rates?confirmedOnly=true'),
    enabled: open && f.costSource === 'LABOR_RATE',
  });

  const save = useMutation({
    mutationFn: () => {
      const body = {
        categoryId: f.categoryId, itemType: f.itemType, materialId: f.materialId || undefined, name: f.name, description: f.description,
        brand: f.brand, model: f.model, origin: f.origin, unitName: (f.costSource === 'LIBRARY_QUOTE' || f.costSource === 'LABOR_RATE') && !f.unitName ? undefined : f.unitName,
        formulaType: f.formulaType,
        formulaParams: Object.fromEntries(FORMULA_PARAMS[f.formulaType].map((p) => [p, parseQty(f.params[p] ?? '')]).filter(([, v]) => v !== '')),
        factor: f.factor ? parseQty(f.factor) : undefined, factorConfirmed: f.factorConfirmed, drawingRef: f.drawingRef,
        costSource: f.costSource, unitCost: f.costSource === 'MANUAL' ? parseVndInput(f.unitCost) : undefined,
        costNote: f.costSource === 'MANUAL' ? f.costNote : undefined, note: f.note,
        normId: f.formulaType === 'POINTS_X_NORM' && f.normId ? f.normId : undefined,
        laborRateId: f.costSource === 'LABOR_RATE' && f.laborRateId ? f.laborRateId : undefined,
      };
      return item
        ? api<BoqItem>(`/projects/${projectId}/boq/items/${item.id}`, { method: 'PUT', json: body })
        : api<BoqItem>(`/projects/${projectId}/boq/items`, { method: 'POST', json: body });
    },
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });

  const factorUsed = f.factor.trim() !== '' && parseQty(f.factor) !== '1';
  const freeQty = f.formulaType === 'MANUAL' || f.formulaType === 'DRAWING';

  return (
    <Dialog open={open} onClose={onClose} title={item ? `Sửa dòng ${item.code}` : 'Thêm dòng BOQ'} className="max-w-3xl">
      <form
        className="grid gap-3 md:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (factorUsed && !f.factorConfirmed) {
            setLocalError(`Hệ số ${f.factor} phải được xác nhận trước khi áp dụng (tick ô xác nhận bên dưới hệ số).`);
            return;
          }
          setLocalError(null);
          save.mutate();
        }}
      >
        <Field label="Nhóm (hạng mục)" className="md:col-span-2">
          <Select value={f.categoryId} onChange={(e) => set('categoryId', e.target.value)} aria-label="Nhóm">
            {categories.map((c) => <option key={c.id} value={c.id}>{c.discipline.name} › {c.code} {c.name}</option>)}
          </Select>
        </Field>
        <Field label="Loại dòng">
          <Select value={f.itemType} onChange={(e) => set('itemType', e.target.value as BoqItemType)} aria-label="Loại dòng">
            {Object.entries(BOQ_ITEM_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>

        <Field label="Vật tư trong thư viện (không bắt buộc)" className="md:col-span-3" hint="Gõ ít nhất 2 ký tự để tìm. Chọn vật tư để lấy tên, ĐVT và giá vốn từ báo giá.">
          {f.materialId ? (
            <div className="flex items-center gap-2 text-sm">
              <span className="rounded bg-slate-100 px-2 py-1">{f.materialLabel}</span>
              <Button type="button" variant="ghost" size="sm" onClick={() => setF((p) => ({ ...p, materialId: '', materialLabel: '', costSource: p.costSource === 'LIBRARY_QUOTE' ? 'NONE' : p.costSource }))}>Bỏ chọn</Button>
            </div>
          ) : (
            <div>
              <Input placeholder="Tìm theo mã, tên, model..." value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Tìm vật tư" />
              {materials.data && (
                <ul className="mt-1 max-h-40 overflow-y-auto rounded border border-slate-200 text-sm">
                  {materials.data.items.length === 0 && <li className="px-3 py-2 text-slate-500">Không tìm thấy vật tư</li>}
                  {materials.data.items.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        className="flex w-full justify-between gap-2 px-3 py-1.5 text-left hover:bg-slate-50"
                        onClick={() =>
                          setF((p) => ({
                            ...p, materialId: m.id, materialLabel: `${m.code} – ${m.name}`, name: p.name || m.name, unitName: m.unit.name,
                            model: p.model || m.model || '', origin: p.origin || m.origin || '', brand: p.brand || m.brand?.name || '',
                            costSource: m.latestQuote ? 'LIBRARY_QUOTE' : p.costSource,
                          }))
                        }
                      >
                        <span>{m.code} – {m.name} <span className="text-slate-400">({m.unit.name})</span></span>
                        <span className="text-xs text-slate-500">{m.latestQuote ? `Giá vốn ${formatVnd(m.latestQuote.unitCost)}` : 'Chưa có báo giá'}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Field>

        <Field label="Tên hạng mục / vật tư" className="md:col-span-2"><Input value={f.name} onChange={(e) => set('name', e.target.value)} aria-label="Tên hạng mục" /></Field>
        <Field label="Đơn vị tính"><Input value={f.unitName} onChange={(e) => set('unitName', e.target.value)} aria-label="Đơn vị tính" /></Field>
        <Field label="Mô tả kỹ thuật" className="md:col-span-3"><Textarea value={f.description} onChange={(e) => set('description', e.target.value)} className="min-h-[56px]" /></Field>
        <Field label="Hãng"><Input value={f.brand} onChange={(e) => set('brand', e.target.value)} /></Field>
        <Field label="Model"><Input value={f.model} onChange={(e) => set('model', e.target.value)} /></Field>
        <Field label="Xuất xứ"><Input value={f.origin} onChange={(e) => set('origin', e.target.value)} /></Field>

        <div className="rounded-md border border-slate-200 p-3 md:col-span-3">
          <div className="grid gap-3 md:grid-cols-4">
            <Field label="Cách tính khối lượng" className="md:col-span-2">
              <Select value={f.formulaType} onChange={(e) => set('formulaType', e.target.value as BoqFormulaType)} aria-label="Công thức">
                {Object.entries(BOQ_FORMULA_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>
            </Field>
            {f.formulaType === 'POINTS_X_NORM' && (
              <Field label="Định mức từ thư viện (đã xác nhận)" hint="Chọn để lấy giá trị định mức; để trống = nhập tay" className="md:col-span-3">
                <Select aria-label="Định mức từ thư viện" value={f.normId} onChange={(e) => {
                  const n = norms.data?.find((x) => x.id === e.target.value);
                  setF((p) => ({ ...p, normId: e.target.value, params: n ? { ...p.params, normPerPoint: n.value } : p.params }));
                }}>
                  <option value="">— Nhập tay —</option>
                  {norms.data?.map((n) => <option key={n.id} value={n.id}>{n.code} v{n.version} – {n.name}: {n.value} {n.unit}/{n.baseUnit}</option>)}
                </Select>
              </Field>
            )}
            {FORMULA_PARAMS[f.formulaType].map((p) => (
              <Field key={p} label={BOQ_FORMULA_PARAM_LABELS[p] ?? p} hint={freeQty ? 'Bỏ trống nếu chưa xác định' : undefined}>
                <Input inputMode="decimal" value={f.params[p] ?? ''} disabled={p === 'normPerPoint' && !!f.normId && f.formulaType === 'POINTS_X_NORM'} onChange={(e) => set('params', { ...f.params, [p]: e.target.value })} aria-label={BOQ_FORMULA_PARAM_LABELS[p] ?? p} />
              </Field>
            ))}
            <Field label="Hệ số hao hụt / dự phòng" hint="Bỏ trống = không áp dụng">
              <Input inputMode="decimal" placeholder="vd. 1,10" value={f.factor} onChange={(e) => set('factor', e.target.value)} aria-label="Hệ số" />
            </Field>
            {factorUsed && (
              <label className="flex items-start gap-2 text-xs text-amber-800 md:col-span-3">
                <input type="checkbox" className="mt-0.5" checked={f.factorConfirmed} onChange={(e) => set('factorConfirmed', e.target.checked)} aria-label="Xác nhận hệ số" />
                Tôi xác nhận áp dụng hệ số {f.factor} cho dòng này (hệ số không bao giờ được áp mặc định).
              </label>
            )}
            {f.formulaType === 'DRAWING' && (
              <Field label="Tham chiếu bản vẽ (bắt buộc)" className="md:col-span-4" hint="Tên file, trang/sheet, layer, vị trí... để truy vết khối lượng">
                <Input value={f.drawingRef} onChange={(e) => set('drawingRef', e.target.value)} aria-label="Tham chiếu bản vẽ" />
              </Field>
            )}
          </div>
        </div>

        <Field label="Nguồn giá vốn">
          <Select value={f.costSource} onChange={(e) => set('costSource', e.target.value as BoqCostSource)} aria-label="Nguồn giá vốn">
            {Object.entries(BOQ_COST_SOURCES).map(([k, v]) => <option key={k} value={k} disabled={k === 'LIBRARY_QUOTE' && !f.materialId}>{v}</option>)}
          </Select>
        </Field>
        {f.costSource === 'MANUAL' && (
          <>
            <Field label="Đơn giá vốn (VND)"><Input inputMode="numeric" value={f.unitCost} onChange={(e) => set('unitCost', e.target.value)} aria-label="Đơn giá vốn" /></Field>
            <Field label="Nguồn giá (bắt buộc)"><Input placeholder="vd. Báo giá NCC A ngày 20/11" value={f.costNote} onChange={(e) => set('costNote', e.target.value)} aria-label="Nguồn giá" /></Field>
          </>
        )}
        {f.costSource === 'LABOR_RATE' && (
          <Field label="Đơn giá nhân công (đã xác nhận)" className="md:col-span-2" hint={laborRates.data?.length === 0 ? 'Chưa có đơn giá nhân công nào được xác nhận – khai báo ở Thư viện đơn giá nhân công' : 'Đơn vị dòng sẽ theo đơn vị của đơn giá'}>
            <Select value={f.laborRateId} onChange={(e) => setF((p) => ({ ...p, laborRateId: e.target.value, unitName: laborRates.data?.find((r) => r.id === e.target.value)?.unit ?? p.unitName }))} aria-label="Đơn giá nhân công">
              <option value="">— Chọn —</option>
              {laborRates.data?.map((r) => <option key={r.id} value={r.id}>{r.code} v{r.version} – {r.name}: {formatVnd(r.rate)} đ/{r.unit}</option>)}
            </Select>
          </Field>
        )}
        {f.costSource === 'LIBRARY_QUOTE' && <p className="self-end text-xs text-slate-500 md:col-span-2">Lấy báo giá còn hiệu lực mới nhất của vật tư (giá vốn đã quy đổi). Giá thị trường / giá trúng thầu không dùng làm giá vốn.</p>}
        <Field label="Ghi chú" className="md:col-span-3"><Input value={f.note} onChange={(e) => set('note', e.target.value)} /></Field>

        {localError && <div className="md:col-span-3"><ErrorBox error={new Error(localError)} /></div>}
        {save.error && <div className="md:col-span-3"><ErrorBox error={save.error} /></div>}
        <div className="flex justify-end gap-2 md:col-span-3">
          <Button type="button" variant="outline" onClick={onClose}>Hủy</Button>
          <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Đang lưu...' : 'Lưu dòng'}</Button>
        </div>
      </form>
    </Dialog>
  );
}
