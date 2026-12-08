'use client';
import Link from 'next/link';
import { use, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, FileSearch, Lock, Pencil, Plus } from 'lucide-react';
import { BOQ_ITEM_TYPES } from '@sati/shared-types';
import { api, ApiError } from '@/lib/api';
import { boqRowsToTsv } from '@/lib/boq';
import { formatDateTime, formatNumber, formatVnd, parseQty, parseVndInput } from '@/lib/format';
import type { BoqCategory, BoqItem, BoqSheet } from '@/lib/types';
import { PageHeader } from '@/components/page-header';
import { ExportButtons } from '@/components/export-buttons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { BoqItemDialog } from '@/components/boq-item-dialog';
import { CategoryDialog, CostNoteDialog, FromImportDialog, PasteDialog, RevisionsDialog, TraceDialog, UnlockDialog } from '@/components/boq-dialogs';
import { cn } from '@/lib/utils';

type EditField = 'name' | 'unitName' | 'quantity' | 'unitCost' | 'note';
const EDIT_FIELDS: EditField[] = ['name', 'unitName', 'quantity', 'unitCost', 'note'];
type StatusFilter = 'ALL' | 'DRAFT' | 'APPROVED' | 'INCOMPLETE';
type SortKey = 'DEFAULT' | 'NAME' | 'AMOUNT_DESC';
const COST_SOURCE_SHORT = { NONE: '—', LIBRARY_QUOTE: 'Thư viện', MANUAL: 'Nhập tay', LABOR_RATE: 'Đơn giá NC' } as const;

export default function BoqPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = use(params);
  const qc = useQueryClient();
  const key = ['boq', projectId];
  const q = useQuery({
    queryKey: key,
    queryFn: () => api<BoqSheet>(`/projects/${projectId}/boq`),
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const create = useMutation({ mutationFn: () => api(`/projects/${projectId}/boq`, { method: 'POST', json: {} }), onSuccess: refresh });

  if (q.isLoading) return <Loading />;
  if (q.error instanceof ApiError && q.error.status === 404) {
    return (
      <div>
        <PageHeader title="Bóc tách BOQ" />
        <Card><CardContent className="space-y-3 text-center">
          <p className="text-sm text-slate-600">Dự án chưa có bảng BOQ.</p>
          {create.error && <ErrorBox error={create.error} />}
          <Button onClick={() => create.mutate()} disabled={create.isPending}>Tạo bảng BOQ</Button>
          <p><Link href={`/projects/${projectId}`} className="text-xs text-accent hover:underline">← Về dự án</Link></p>
        </CardContent></Card>
      </div>
    );
  }
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return null;
  return <BoqGrid sheet={q.data} projectId={projectId} refresh={refresh} />;
}

function BoqGrid({ sheet, projectId, refresh }: { sheet: BoqSheet; projectId: string; refresh: () => void }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [disc, setDisc] = useState('');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [sort, setSort] = useState<SortKey>('DEFAULT');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id: string; field: EditField } | null>(null);
  const [dialog, setDialog] = useState<null | 'category' | 'item' | 'paste' | 'unlock' | 'revisions' | 'import' | 'delete'>(null);
  const [dialogCat, setDialogCat] = useState<string | undefined>();
  const [editItem, setEditItem] = useState<BoqItem | null>(null);
  const [trace, setTrace] = useState<BoqItem | null>(null);
  const [pendingCost, setPendingCost] = useState<{ item: BoqItem; value: string; next?: { id: string; field: EditField } | null } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const disciplines = useMemo(() => {
    const m = new Map<string, BoqCategory['discipline']>();
    for (const c of sheet.categories) m.set(c.disciplineId, c.discipline);
    return [...m.values()].sort((a, b) => a.sortOrder - b.sortOrder);
  }, [sheet.categories]);

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    const catDisc = new Map(sheet.categories.map((c) => [c.id, c.disciplineId]));
    let items = sheet.items.filter((i) => {
      if (disc && catDisc.get(i.categoryId) !== disc) return false;
      if (status === 'DRAFT' && i.status !== 'DRAFT') return false;
      if (status === 'APPROVED' && i.status !== 'APPROVED') return false;
      if (status === 'INCOMPLETE' && i.costAmount !== null) return false;
      if (s && ![i.code, i.name, i.brand, i.model, i.description, i.note].some((v) => v?.toLowerCase().includes(s))) return false;
      return true;
    });
    if (sort === 'NAME') items = [...items].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    if (sort === 'AMOUNT_DESC') items = [...items].sort((a, b) => Number(b.costAmount ?? -1) - Number(a.costAmount ?? -1));
    return items;
  }, [sheet, search, disc, status, sort]);

  const groups = useMemo(() => {
    const cats = sheet.categories.filter((c) => !disc || c.disciplineId === disc);
    return disciplines
      .filter((d) => cats.some((c) => c.disciplineId === d.id))
      .map((d) => ({ discipline: d, categories: cats.filter((c) => c.disciplineId === d.id).map((c) => ({ category: c, items: filtered.filter((i) => i.categoryId === c.id) })) }));
  }, [sheet.categories, disciplines, filtered, disc]);

  /** Thứ tự các dòng đang hiển thị – để di chuyển ô bằng Enter/Tab như Excel. */
  const visibleOrder = useMemo(
    () => groups.flatMap((g) => g.categories.filter((c) => !collapsed.has(c.category.id)).flatMap((c) => c.items.filter((i) => i.status !== 'APPROVED').map((i) => i.id))),
    [groups, collapsed],
  );
  const filtering = !!(search || disc || status !== 'ALL');

  const mergeItem = (updated: BoqItem) =>
    qc.setQueryData<BoqSheet>(['boq', projectId], (old) => (old ? { ...old, items: old.items.map((i) => (i.id === updated.id ? { ...i, ...updated, sources: i.sources, material: i.material } : i)) } : old));

  const patch = useMutation({
    mutationFn: ({ item, body }: { item: BoqItem; body: Record<string, string> }) =>
      api<BoqItem>(`/projects/${projectId}/boq/items/${item.id}`, { method: 'PATCH', json: { expectedUpdatedAt: item.updatedAt, ...body } }),
    onSuccess: (u) => {
      mergeItem(u);
      setError(null);
      refresh();
    },
    onError: (e) => {
      setError(e);
      refresh();
    },
  });

  const bulk = useMutation({
    mutationFn: ({ path, json }: { path: string; json: unknown }) => api<Record<string, unknown>>(`/projects/${projectId}/boq/${path}`, { method: 'POST', json }),
    onSuccess: (r, v) => {
      setError(null);
      setSelected(new Set());
      if (v.path === 'approve') setMessage(`Đã duyệt và khóa ${r.approved} dòng.`);
      if (v.path === 'items/delete') setMessage(`Đã xóa ${r.deleted} dòng.`);
      if (v.path === 'refresh-costs') setMessage(`Đã kiểm tra ${r.checked} dòng lấy giá thư viện: cập nhật ${r.changed}.${(r.missing as string[]).length ? ` Không còn báo giá hiệu lực: ${(r.missing as string[]).join(', ')}.` : ''}`);
      refresh();
    },
    onError: setError,
  });

  const moveNext = (id: string, field: EditField, dir: 'down' | 'right') => {
    if (dir === 'right') {
      const fi = EDIT_FIELDS.indexOf(field);
      if (fi < EDIT_FIELDS.length - 1) return { id, field: EDIT_FIELDS[fi + 1] };
      const ni = visibleOrder.indexOf(id) + 1;
      return ni < visibleOrder.length ? { id: visibleOrder[ni], field: EDIT_FIELDS[0] } : null;
    }
    const ni = visibleOrder.indexOf(id) + 1;
    return ni < visibleOrder.length ? { id: visibleOrder[ni], field } : null;
  };

  const commit = (item: BoqItem, field: EditField, raw: string, next: { id: string; field: EditField } | null) => {
    const current = { name: item.name, unitName: item.unitName ?? '', quantity: item.quantity ?? '', unitCost: item.unitCost ?? '', note: item.note ?? '' }[field];
    const value = field === 'quantity' ? parseQty(raw) : field === 'unitCost' ? parseVndInput(raw) : raw.trim();
    const same = field === 'quantity' || field === 'unitCost' ? (value === '' ? current === '' : current !== '' && Number(value) === Number(current)) : value === current;
    if (same) {
      setEditing(next);
      return;
    }
    if (field === 'name' && !value) {
      setError(new Error('Tên hạng mục không được để trống'));
      return;
    }
    if (field === 'unitCost' && value !== '' && item.costSource !== 'MANUAL') {
      setPendingCost({ item, value, next });
      setEditing(null);
      return;
    }
    patch.mutate({ item, body: { [field]: value } });
    setEditing(next);
  };

  const selectedItems = sheet.items.filter((i) => selected.has(i.id));
  const selApproved = selectedItems.filter((i) => i.status === 'APPROVED');
  const selDraft = selectedItems.filter((i) => i.status === 'DRAFT');
  const toggle = (ids: string[], on: boolean) => setSelected((p) => { const n = new Set(p); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n; });
  const copy = async () => {
    const tsv = boqRowsToTsv(selectedItems.length ? selectedItems : filtered);
    try {
      await navigator.clipboard.writeText(tsv);
      setMessage(`Đã sao chép ${selectedItems.length || filtered.length} dòng – dán (Ctrl+V) vào Excel.`);
    } catch {
      setError(new Error('Trình duyệt không cho phép sao chép tự động. Hãy chọn vùng bảng và nhấn Ctrl+C.'));
    }
  };

  const t = sheet.summary.total;
  return (
    <div>
      <Link href={`/projects/${projectId}`} className="text-xs text-accent hover:underline">← {sheet.project.code} – {sheet.project.name}</Link>
      <PageHeader
        title="Bóc tách BOQ"
        description="Khối lượng và giá vốn nội bộ – không hiển thị cho khách hàng"
        actions={<>
          <Button variant="outline" onClick={() => setDialog('revisions')}>Phiên bản {sheet.currentRevisionNo ? `R${sheet.currentRevisionNo}` : ''}{sheet.hasUnsavedChanges && sheet.items.length > 0 ? ' •' : ''}</Button>
          <Button variant="outline" onClick={() => setDialog('import')}>Tạo từ import Excel</Button>
        </>}
      />
      {sheet.items.length > 0 && (
        <div className="mb-3 flex justify-end"><ExportButtons path={`/projects/${projectId}/boq/export`} label="Xuất BOQ nội bộ (có giá vốn)" testId="export-boq" /></div>
      )}

      <div className="mb-4 grid gap-3 md:grid-cols-4">
        <Stat label="Tổng giá vốn BOQ" value={formatVnd(t.total)} testId="boq-total" />
        <Stat label="Số dòng" value={String(t.lines)} />
        <Stat label="Dòng chưa đủ khối lượng / giá vốn" value={String(t.incompleteLines)} tone={t.incompleteLines ? 'amber' : undefined} hint="Không được tính vào tổng – cần bổ sung" />
        <Stat label="Phiên bản đã lưu" value={sheet.currentRevisionNo ? `R${sheet.currentRevisionNo}` : 'Chưa có'} hint={sheet.hasUnsavedChanges && sheet.items.length ? 'Có thay đổi chưa lưu phiên bản' : `Cập nhật ${formatDateTime(sheet.updatedAt)}`} />
      </div>

      <Card className="mb-3">
        <div className="flex flex-wrap items-center gap-2 p-3">
          <Button size="sm" onClick={() => setDialog('category')}><Plus className="h-3.5 w-3.5" /> Nhóm</Button>
          <Button size="sm" variant="accent" disabled={!sheet.categories.length} onClick={() => { setEditItem(null); setDialogCat(undefined); setDialog('item'); }}><Plus className="h-3.5 w-3.5" /> Dòng</Button>
          <Button size="sm" variant="outline" disabled={!sheet.categories.length} onClick={() => { setDialogCat(undefined); setDialog('paste'); }}>Dán từ Excel</Button>
          <Button size="sm" variant="outline" disabled={!sheet.items.length} onClick={copy}>Sao chép{selected.size ? ` (${selected.size})` : ''}</Button>
          <Button size="sm" variant="outline" disabled={bulk.isPending} onClick={() => bulk.mutate({ path: 'refresh-costs', json: {} })}>Cập nhật giá thư viện</Button>
          <span className="mx-1 h-5 w-px bg-slate-200" />
          <Button size="sm" variant="outline" disabled={!selDraft.length || bulk.isPending} onClick={() => bulk.mutate({ path: 'approve', json: { itemIds: selDraft.map((i) => i.id) } })}>Duyệt & khóa ({selDraft.length})</Button>
          <Button size="sm" variant="outline" disabled={!selApproved.length} onClick={() => setDialog('unlock')}>Mở khóa ({selApproved.length})</Button>
          <Button size="sm" variant="destructive" disabled={!selDraft.length || selApproved.length > 0} onClick={() => setDialog('delete')}>Xóa ({selDraft.length})</Button>
          <div className="ml-auto flex flex-wrap gap-2">
            <Input className="h-8 w-48" placeholder="Tìm mã, tên, model..." value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Tìm trong BOQ" />
            <Select className="h-8 w-40" value={disc} onChange={(e) => setDisc(e.target.value)} aria-label="Lọc bộ môn">
              <option value="">Mọi bộ môn</option>
              {disciplines.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
            <Select className="h-8 w-44" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} aria-label="Lọc trạng thái">
              <option value="ALL">Mọi trạng thái</option><option value="DRAFT">Chưa duyệt</option><option value="APPROVED">Đã duyệt (khóa)</option><option value="INCOMPLETE">Thiếu khối lượng/giá</option>
            </Select>
            <Select className="h-8 w-40" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sắp xếp">
              <option value="DEFAULT">Thứ tự nhập</option><option value="NAME">Theo tên</option><option value="AMOUNT_DESC">Thành tiền giảm dần</option>
            </Select>
          </div>
        </div>
        {message && <p className="border-t border-slate-100 px-3 py-2 text-sm text-emerald-700" role="status">{message} <button className="ml-2 text-xs text-slate-400" onClick={() => setMessage(null)}>Đóng</button></p>}
        {error ? <ErrorBox error={error} className="m-3" /> : null}
      </Card>

      {sheet.categories.length === 0 ? (
        <Card><Empty>Chưa có nhóm nào. Bấm “+ Nhóm” để tạo nhóm theo bộ môn (Nội thất, Điện, Mạng...), hoặc “Tạo từ import Excel”.</Empty></Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[1200px] border-collapse text-xs" data-testid="boq-grid">
            <thead className="sticky top-0 z-10 bg-slate-50">
              <tr className="text-left text-slate-600">
                <th className="w-8 border-b border-slate-200 px-2 py-2">
                  <input type="checkbox" aria-label="Chọn tất cả" checked={filtered.length > 0 && filtered.every((i) => selected.has(i.id))} onChange={(e) => toggle(filtered.map((i) => i.id), e.target.checked)} />
                </th>
                {['Mã', 'Loại', 'Tên hạng mục / mô tả', 'ĐVT', 'Khối lượng', 'Cách tính', 'Đơn giá vốn', 'Thành tiền vốn', 'Nguồn giá', 'Ghi chú', ''].map((h, i) => (
                  <th key={i} className={cn('whitespace-nowrap border-b border-slate-200 px-2 py-2 font-semibold', [4, 6, 7].includes(i) && 'text-right')}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <DisciplineBlock key={g.discipline.id}>
                  <tr className="bg-navy-50">
                    <td colSpan={8} className="px-2 py-1.5 font-semibold text-navy">{g.discipline.name}</td>
                    <td className="num px-2 py-1.5 text-right font-semibold text-navy">{formatVnd(sheet.summary.byDiscipline[g.discipline.id]?.total ?? '0')}</td>
                    <td colSpan={3} />
                  </tr>
                  {g.categories.map(({ category: c, items }) => {
                    const sum = sheet.summary.byCategory[c.id];
                    const isCollapsed = collapsed.has(c.id);
                    if (filtering && items.length === 0) return null;
                    return (
                      <CategoryBlock key={c.id}>
                        <tr className="bg-slate-50" data-testid={`boq-cat-${c.code}`}>
                          <td className="px-2 py-1.5">
                            <input type="checkbox" aria-label={`Chọn nhóm ${c.code}`} checked={items.length > 0 && items.every((i) => selected.has(i.id))} onChange={(e) => toggle(items.map((i) => i.id), e.target.checked)} />
                          </td>
                          <td colSpan={7} className="px-2 py-1.5 font-medium">
                            <button className="inline-flex items-center gap-1" onClick={() => setCollapsed((p) => { const n = new Set(p); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}>
                              {isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                              {c.code} · {c.name}
                            </button>
                            <span className="ml-2 font-normal text-slate-500">{sum?.lines ?? 0} dòng{sum?.incompleteLines ? ` · ${sum.incompleteLines} thiếu dữ liệu` : ''}</span>
                          </td>
                          <td className="num px-2 py-1.5 text-right font-semibold" data-testid={`boq-cat-total-${c.code}`}>{formatVnd(sum?.total ?? '0')}</td>
                          <td colSpan={3} className="px-2 py-1.5 text-right">
                            <button className="mr-2 text-accent hover:underline" onClick={() => { setEditItem(null); setDialogCat(c.id); setDialog('item'); }}>+ Dòng</button>
                            <button className="text-accent hover:underline" onClick={() => { setDialogCat(c.id); setDialog('paste'); }}>Dán</button>
                          </td>
                        </tr>
                        {!isCollapsed && items.map((i) => (
                          <ItemRow
                            key={i.id} item={i} selected={selected.has(i.id)} onSelect={(on) => toggle([i.id], on)}
                            editing={editing?.id === i.id ? editing.field : null}
                            onEdit={(field) => setEditing({ id: i.id, field })}
                            onCancel={() => setEditing(null)}
                            onCommit={(field, raw, dir) => commit(i, field, raw, dir ? moveNext(i.id, field, dir) : null)}
                            onTrace={() => setTrace(i)}
                            onOpen={() => { setEditItem(i); setDialog('item'); }}
                          />
                        ))}
                        {!isCollapsed && items.length === 0 && <tr><td colSpan={12} className="px-10 py-2 text-slate-400">Nhóm chưa có dòng.</td></tr>}
                      </CategoryBlock>
                    );
                  })}
                </DisciplineBlock>
              ))}
              <tr className="bg-navy text-white">
                <td colSpan={8} className="px-2 py-2 font-semibold">TỔNG GIÁ VỐN BOQ {t.incompleteLines ? `(chưa gồm ${t.incompleteLines} dòng thiếu dữ liệu)` : ''}</td>
                <td className="num px-2 py-2 text-right font-semibold">{formatVnd(t.total)}</td>
                <td colSpan={3} />
              </tr>
            </tbody>
          </table>
          <p className="p-3 text-xs text-slate-500">Bấm vào ô Tên, ĐVT, Khối lượng, Đơn giá vốn, Ghi chú để sửa nhanh · Enter: lưu và xuống dòng · Tab: lưu và sang ô bên phải · Esc: hủy. Dòng đã duyệt bị khóa.</p>
        </Card>
      )}

      <CategoryDialog open={dialog === 'category'} onClose={() => setDialog(null)} projectId={projectId} onSaved={refresh} />
      <BoqItemDialog open={dialog === 'item'} onClose={() => setDialog(null)} projectId={projectId} categories={sheet.categories} item={editItem} categoryId={dialogCat} onSaved={refresh} />
      <PasteDialog open={dialog === 'paste'} onClose={() => setDialog(null)} projectId={projectId} categories={sheet.categories} categoryId={dialogCat} onSaved={refresh} />
      <UnlockDialog open={dialog === 'unlock'} onClose={() => setDialog(null)} projectId={projectId} itemIds={selApproved.map((i) => i.id)} onSaved={() => { setSelected(new Set()); refresh(); }} />
      <RevisionsDialog open={dialog === 'revisions'} onClose={() => setDialog(null)} projectId={projectId} revisions={sheet.revisions} hasUnsavedChanges={sheet.hasUnsavedChanges && sheet.items.length > 0} onSaved={refresh} />
      <FromImportDialog open={dialog === 'import'} onClose={() => setDialog(null)} projectId={projectId} onSaved={refresh} />
      <TraceDialog open={!!trace} onClose={() => setTrace(null)} projectId={projectId} item={trace} />
      <CostNoteDialog
        open={!!pendingCost} value={pendingCost?.value ?? ''} onClose={() => setPendingCost(null)}
        onSubmit={(note) => {
          if (!pendingCost) return;
          patch.mutate({ item: pendingCost.item, body: { unitCost: pendingCost.value, costNote: note } });
          setEditing(pendingCost.next ?? null);
          setPendingCost(null);
        }}
      />
      <Dialog open={dialog === 'delete'} onClose={() => setDialog(null)} title={`Xóa ${selDraft.length} dòng BOQ?`}>
        <p className="text-sm text-slate-600">Các dòng sẽ bị ẩn khỏi BOQ (vẫn lưu trong lịch sử và các phiên bản đã lưu). Dòng đã duyệt không xóa được.</p>
        <ul className="my-2 max-h-40 overflow-y-auto text-xs">{selDraft.map((i) => <li key={i.id}>{i.code} – {i.name}</li>)}</ul>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDialog(null)}>Hủy</Button>
          <Button variant="destructive" onClick={() => { bulk.mutate({ path: 'items/delete', json: { itemIds: selDraft.map((i) => i.id) } }); setDialog(null); }}>Xác nhận xóa</Button>
        </div>
      </Dialog>
    </div>
  );
}

function DisciplineBlock({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
const CategoryBlock = DisciplineBlock;

function Stat({ label, value, hint, tone, testId }: { label: string; value: string; hint?: string; tone?: 'amber'; testId?: string }) {
  return (
    <Card className="p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={cn('num mt-0.5 text-lg font-semibold text-navy', tone === 'amber' && 'text-amber-700')} data-testid={testId}>{value}</p>
      {hint && <p className="text-[11px] text-slate-400">{hint}</p>}
    </Card>
  );
}

function ItemRow({
  item, selected, onSelect, editing, onEdit, onCancel, onCommit, onTrace, onOpen,
}: {
  item: BoqItem; selected: boolean; onSelect: (on: boolean) => void; editing: EditField | null; onEdit: (f: EditField) => void;
  onCancel: () => void; onCommit: (f: EditField, raw: string, dir: 'down' | 'right' | null) => void; onTrace: () => void; onOpen: () => void;
}) {
  const locked = item.status === 'APPROVED';
  const cell = (field: EditField, display: React.ReactNode, raw: string, className?: string) => (
    <EditableCell
      field={field} display={display} raw={raw} className={className} locked={locked} editing={editing === field}
      onEdit={() => onEdit(field)} onCancel={onCancel} onCommit={(v, dir) => onCommit(field, v, dir)}
    />
  );
  const missingQty = item.quantity === null;
  const missingCost = item.unitCost === null;
  return (
    <tr className={cn('border-b border-slate-100 hover:bg-slate-50/60', selected && 'bg-accent-50/50', locked && 'bg-emerald-50/30')} data-testid={`boq-row-${item.code}`}>
      <td className="px-2 py-1"><input type="checkbox" aria-label={`Chọn ${item.code}`} checked={selected} onChange={(e) => onSelect(e.target.checked)} /></td>
      <td className="whitespace-nowrap px-2 py-1 font-mono text-[11px] text-slate-500">{item.code}{locked && <Lock className="ml-1 inline h-3 w-3 text-emerald-600" aria-label="Đã duyệt" />}</td>
      <td className="whitespace-nowrap px-2 py-1"><Badge>{BOQ_ITEM_TYPES[item.itemType]}</Badge></td>
      {cell('name', <span>{item.name}{(item.brand || item.model) && <span className="block text-[11px] text-slate-500">{[item.brand, item.model, item.origin].filter(Boolean).join(' · ')}</span>}</span>, item.name, 'min-w-[220px]')}
      {cell('unitName', item.unitName ?? '—', item.unitName ?? '', 'w-16')}
      {cell('quantity', missingQty ? <span className="text-amber-600">Chưa có</span> : formatNumber(item.quantity), item.quantity ? formatNumber(item.quantity) : '', 'num w-24 whitespace-nowrap text-right')}
      <td className="max-w-[180px] truncate px-2 py-1 text-[11px] text-slate-500" title={item.formulaText ?? ''}>{item.formulaText ?? (item.formulaType === 'MANUAL' ? 'Nhập tay' : item.formulaType === 'DRAWING' ? 'Theo bản vẽ' : '—')}</td>
      {cell('unitCost', missingCost ? <span className="text-amber-600">Chưa có</span> : formatVnd(item.unitCost), item.unitCost ? formatNumber(item.unitCost) : '', 'num w-28 whitespace-nowrap text-right')}
      <td className="num whitespace-nowrap px-2 py-1 text-right font-medium">{item.costAmount === null ? <span className="text-slate-400">—</span> : formatVnd(item.costAmount)}</td>
      <td className="max-w-[160px] truncate px-2 py-1 text-[11px]" title={item.costNote ?? ''}>{COST_SOURCE_SHORT[item.costSource]}{item.costNote && <span className="block truncate text-slate-500">{item.costNote}</span>}</td>
      {cell('note', item.note ?? '', item.note ?? '', 'max-w-[160px] text-[11px] text-slate-600')}
      <td className="whitespace-nowrap px-2 py-1 text-right">
        <button className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={onTrace} aria-label={`Truy vết ${item.code}`} title="Truy vết nguồn & lịch sử"><FileSearch className="h-3.5 w-3.5" /></button>
        {!locked && <button className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={onOpen} aria-label={`Sửa đầy đủ ${item.code}`} title="Sửa đầy đủ (công thức, vật tư)"><Pencil className="h-3.5 w-3.5" /></button>}
      </td>
    </tr>
  );
}

function EditableCell({
  field, display, raw, className, locked, editing, onEdit, onCancel, onCommit,
}: {
  field: EditField; display: React.ReactNode; raw: string; className?: string; locked: boolean; editing: boolean;
  onEdit: () => void; onCancel: () => void; onCommit: (v: string, dir: 'down' | 'right' | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  if (editing) {
    return (
      <td className={cn('p-0', className)}>
        <input
          ref={ref}
          autoFocus
          defaultValue={raw}
          aria-label={`Sửa ${field}`}
          inputMode={field === 'quantity' || field === 'unitCost' ? 'decimal' : undefined}
          className={cn('h-7 w-full border-2 border-accent bg-white px-1.5 text-xs outline-none', (field === 'quantity' || field === 'unitCost') && 'text-right')}
          onFocus={(e) => { done.current = false; e.currentTarget.select(); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              done.current = true;
              onCommit(e.currentTarget.value, e.key === 'Enter' ? 'down' : 'right');
            } else if (e.key === 'Escape') {
              done.current = true;
              onCancel();
            }
          }}
          onBlur={(e) => { if (!done.current) onCommit(e.currentTarget.value, null); }}
        />
      </td>
    );
  }
  return (
    <td
      className={cn('px-2 py-1', !locked && 'cursor-text hover:bg-accent-50/60', className)}
      onClick={() => !locked && onEdit()}
      data-field={field}
    >
      {display}
    </td>
  );
}
