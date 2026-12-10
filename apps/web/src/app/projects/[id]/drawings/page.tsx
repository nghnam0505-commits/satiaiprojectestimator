'use client';
import Link from 'next/link';
import { Suspense, use, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, ScanSearch, TriangleAlert } from 'lucide-react';
import { CAD_QUANTITY_KINDS, cadLineReference, type CadQuantityKind, type CadResult } from '@sati/shared-types';
import { api } from '@/lib/api';
import { formatDateTime, formatNumber } from '@/lib/format';
import type { BoqItemType, BoqSheet, CadAnalysis, CadAnalysisListItem, Project, ProjectDocument } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';

const ITEM_TYPES: Record<BoqItemType, string> = { MATERIAL: 'Vật tư', EQUIPMENT: 'Thiết bị', LABOR: 'Nhân công', CONSUMABLE: 'Vật tư phụ', SERVICE: 'Dịch vụ', WORK_PACKAGE: 'Gói công việc' };
const CAD_EXT = ['dxf', 'dwg'];

interface Pick { kind: CadQuantityKind; layer: string; block?: string }
const keyOf = (p: Pick) => `${p.kind}|${p.layer}|${p.block ?? ''}`;

/** Số mét theo kết quả (chỉ để XEM TRƯỚC – máy chủ tính lại khi tạo dòng BOQ). */
function preview(r: CadResult, p: Pick, toMeter: number | null): { raw: string; qty: number | null } {
  if (p.kind === 'BLOCK_COUNT') {
    const b = r.blocks.find((x) => x.block === p.block && x.layer === p.layer);
    return { raw: `${b?.count ?? 0} block`, qty: b?.count ?? null };
  }
  if (p.kind === 'LAYER_LENGTH') {
    const l = r.lengths.find((x) => x.layer === p.layer);
    return { raw: `${formatNumber(String(l?.length ?? 0))} ${r.units.name ?? 'đv'}`, qty: l && toMeter ? l.length * toMeter : null };
  }
  const a = r.areas.find((x) => x.layer === p.layer);
  return { raw: `${formatNumber(String(a?.area ?? 0))} ${r.units.name ?? 'đv'}²`, qty: a && toMeter ? a.area * toMeter * toMeter : null };
}
const round4 = (n: number) => String(Math.round(n * 10000) / 10000);
/** Số thập phân nhỏ (hệ số, đơn vị): chấp nhận dấu phẩy hoặc chấm thập phân – không hiểu là phân cách nghìn (0.001 ≠ 1). */
const parseDec = (s: string) => s.trim().replace(/\s/g, '').replace(',', '.');

export default function DrawingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense fallback={<Loading />}><DrawingsInner projectId={id} /></Suspense>;
}

function DrawingsInner({ projectId }: { projectId: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const selected = sp.get('a') ?? '';
  const select = (a: string) => router.replace(`/projects/${projectId}/drawings${a ? `?a=${a}` : ''}`);
  const project = useQuery({ queryKey: ['project', projectId], queryFn: () => api<Project>(`/projects/${projectId}`) });
  const list = useQuery({ queryKey: ['cad-analyses', projectId], queryFn: () => api<CadAnalysisListItem[]>(`/projects/${projectId}/cad-analyses`) });
  const docs = useQuery({ queryKey: ['documents', projectId], queryFn: () => api<ProjectDocument[]>(`/projects/${projectId}/documents`) });
  const drawings = (docs.data ?? []).filter((d) => d.latestVersion && CAD_EXT.includes(d.latestVersion.extension));
  const analyze = useMutation({
    mutationFn: (d: ProjectDocument) => api<CadAnalysis>(`/projects/${projectId}/documents/${d.id}/versions/${d.latestVersion!.versionNo}/cad-analysis`, { method: 'POST', json: {} }),
    onSuccess: (a) => {
      qc.invalidateQueries({ queryKey: ['cad-analyses', projectId] });
      select(a.id);
    },
  });

  return (
    <div className="space-y-4">
      <div>
        <Link href={`/projects/${projectId}`} className="text-xs text-accent hover:underline">← {project.data ? `${project.data.code} – ${project.data.name}` : 'Dự án'}</Link>
        <h1 className="text-xl font-semibold text-navy">Phân tích bản vẽ CAD</h1>
        <p className="max-w-3xl text-sm text-slate-500">
          Đọc bản vẽ DXF (DWG khi máy chủ có công cụ chuyển đổi) ngay trên máy chủ của công ty – không gửi ra ngoài, không dùng AI.
          Số liệu là số đo hình học trên bản vẽ (đếm block, chiều dài theo layer, diện tích polyline kín): bạn chọn, kiểm tra rồi mới đưa vào BOQ dưới dạng dòng nháp.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Bản vẽ của dự án</CardTitle></CardHeader>
            <CardContent className="space-y-2 p-3" data-testid="cad-drawings">
              {docs.isLoading && <Loading />}
              {docs.data && drawings.length === 0 && (
                <p className="text-xs text-slate-500">Chưa có file .dxf/.dwg. Tải bản vẽ lên ở mục “Hồ sơ và bản vẽ” của <Link className="text-accent hover:underline" href={`/projects/${projectId}`}>dự án</Link>.</p>
              )}
              {drawings.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-2 rounded border border-slate-100 p-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-navy" title={d.title}>{d.title}</div>
                    <div className="text-xs text-slate-400">{d.latestVersion!.extension.toUpperCase()} · v{d.currentVersionNo}</div>
                  </div>
                  <Button size="sm" variant="outline" disabled={analyze.isPending} onClick={() => analyze.mutate(d)} aria-label={`Phân tích ${d.title}`}>
                    <ScanSearch className="h-4 w-4" /> Phân tích
                  </Button>
                </div>
              ))}
              {analyze.isPending && <p className="text-xs text-slate-500">Đang đọc bản vẽ...</p>}
              {analyze.error && <ErrorBox error={analyze.error} />}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Kết quả đã phân tích</CardTitle></CardHeader>
            <CardContent className="space-y-1 p-2" data-testid="cad-list">
              {list.isLoading && <Loading />}
              {list.error && <ErrorBox error={list.error} />}
              {list.data?.length === 0 && <p className="p-2 text-xs text-slate-500">Chưa có kết quả. Bấm “Phân tích” ở bản vẽ phía trên.</p>}
              {list.data?.map((a) => (
                <button key={a.id} onClick={() => select(a.id)} className={`w-full rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50 ${a.id === selected ? 'bg-accent-50' : ''}`}>
                  <div className="truncate font-medium text-navy" title={a.fileName}>{a.fileName} <span className="text-xs font-normal text-slate-400">v{a.documentVersionNo}</span></div>
                  <div className="text-xs text-slate-500">{a.summary.blocks} block · {a.summary.lengthLayers} layer có đường · {a.summary.areaLayers} layer có diện tích</div>
                  <div className="flex items-center gap-1 text-xs text-slate-400">
                    {formatDateTime(a.createdAt)}
                    {!a.unitName && <Badge tone="amber">Chưa rõ đơn vị</Badge>}
                    {a.boqLinks > 0 && <Badge tone="green">{a.boqLinks} dòng BOQ</Badge>}
                  </div>
                </button>
              ))}
            </CardContent>
          </Card>
        </div>
        {selected ? <AnalysisDetail key={selected} projectId={projectId} id={selected} /> : <Card><Empty>Chọn một kết quả phân tích ở cột trái, hoặc bấm “Phân tích” một bản vẽ.</Empty></Card>}
      </div>
    </div>
  );
}

type Tab = 'blocks' | 'lengths' | 'areas' | 'texts' | 'dims' | 'layers' | 'boq';

function AnalysisDetail({ projectId, id }: { projectId: string; id: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['cad-analysis', id], queryFn: () => api<CadAnalysis>(`/projects/${projectId}/cad-analyses/${id}`) });
  const [tab, setTab] = useState<Tab>('blocks');
  const [picked, setPicked] = useState<Record<string, Pick>>({});
  const [dialog, setDialog] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  if (q.isLoading) return <Card><Loading /></Card>;
  if (q.error || !q.data) return <Card><ErrorBox error={q.error} className="m-3" /></Card>;
  const a = q.data;
  const r = a.result;
  const toMeter = a.toMeter ? Number(a.toMeter) : null;
  const toggle = (p: Pick) => setPicked((s) => {
    const k = keyOf(p);
    const n = { ...s };
    if (n[k]) delete n[k]; else n[k] = p;
    return n;
  });
  const count = Object.keys(picked).length;
  const tabs: [Tab, string, number][] = [
    ['blocks', 'Đếm block', r.blocks.length], ['lengths', 'Chiều dài theo layer', r.lengths.length], ['areas', 'Diện tích', r.areas.length],
    ['texts', 'Chữ', r.textTotal], ['dims', 'Kích thước', r.dimensionTotal], ['layers', 'Layer', r.layers.length], ['boq', 'Đã đưa vào BOQ', a.boqLinks.length],
  ];
  const Check = ({ p }: { p: Pick }) => (
    <input type="checkbox" checked={!!picked[keyOf(p)]} onChange={() => toggle(p)} aria-label={`Chọn ${cadLineReference(p.kind, p.layer, p.block)}`} />
  );

  return (
    <Card>
      <CardHeader className="flex-wrap gap-2">
        <div>
          <CardTitle>{a.fileName} <span className="text-sm font-normal text-slate-400">v{a.documentVersionNo}</span></CardTitle>
          <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-slate-500">
            <Badge>{a.sourceFormat}{r.convertedFrom ? ` → DXF (${r.converter})` : ''}</Badge>
            {a.unitName ? <Badge tone="navy">Đơn vị: {a.unitName}</Badge> : <Badge tone="amber">Bản vẽ không ghi đơn vị</Badge>}
            <span>DXF {r.dxfVersion} · {r.modelSpaceEntities} đối tượng · phân tích lúc {formatDateTime(a.createdAt)}</span>
          </div>
        </div>
        <Button variant="accent" disabled={count === 0 || a.documentDeleted} onClick={() => setDialog(true)}>
          <ArrowRightLeft className="h-4 w-4" /> Đưa {count || ''} số liệu vào BOQ
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {r.warnings.length > 0 && (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800" data-testid="cad-warnings">
            {r.warnings.map((w) => <div key={w} className="flex gap-1"><TriangleAlert className="h-3.5 w-3.5 shrink-0" /> {w}</div>)}
          </div>
        )}
        {a.documentDeleted && <ErrorBox error={new Error('Bản vẽ đã bị xóa khỏi dự án – không dùng làm cơ sở khối lượng')} />}
        {done !== null && <p className="text-sm text-emerald-700">Đã tạo {done} dòng BOQ (nháp, chưa có giá vốn). <Link className="text-accent hover:underline" href={`/projects/${projectId}/boq`}>Mở BOQ →</Link></p>}
        <div className="flex flex-wrap gap-1 border-b border-slate-100 pb-2" role="tablist">
          {tabs.map(([k, label, n]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded px-2.5 py-1 text-xs ${tab === k ? 'bg-navy text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{label} ({n})</button>
          ))}
        </div>

        {tab === 'blocks' && (r.blocks.length === 0 ? <Empty>Bản vẽ không có block (INSERT) trong Model space.</Empty> : (
          <Table>
            <thead><tr><Th className="w-8" /><Th>Block</Th><Th>Layer</Th><Th className="text-right">Số lượng</Th></tr></thead>
            <tbody>{r.blocks.map((b) => (
              <tr key={`${b.block}|${b.layer}`}><Td><Check p={{ kind: 'BLOCK_COUNT', layer: b.layer, block: b.block }} /></Td><Td className="font-mono">{b.block}</Td><Td>{b.layer}</Td><Td className="num">{formatNumber(String(b.count))}</Td></tr>
            ))}</tbody>
          </Table>
        ))}
        {tab === 'lengths' && (r.lengths.length === 0 ? <Empty>Không có đường (LINE/POLYLINE/ARC/SPLINE).</Empty> : (
          <Table>
            <thead><tr><Th className="w-8" /><Th>Layer</Th><Th className="text-right">Số đối tượng</Th><Th className="text-right">Chiều dài ({r.units.name ?? 'đv bản vẽ'})</Th><Th className="text-right">Mét</Th><Th>Theo loại</Th></tr></thead>
            <tbody>{r.lengths.map((l) => (
              <tr key={l.layer}>
                <Td><Check p={{ kind: 'LAYER_LENGTH', layer: l.layer }} /></Td><Td>{l.layer}</Td><Td className="num">{l.entityCount}</Td>
                <Td className="num">{formatNumber(String(l.length))}</Td><Td className="num">{l.lengthM !== null ? formatNumber(String(l.lengthM)) : '—'}</Td>
                <Td className="text-xs text-slate-500">{Object.entries(l.byType).map(([t, v]) => `${t}: ${formatNumber(String(v))}`).join('; ')}</Td>
              </tr>
            ))}</tbody>
          </Table>
        ))}
        {tab === 'areas' && (r.areas.length === 0 ? <Empty>Không có polyline kín.</Empty> : (
          <Table>
            <thead><tr><Th className="w-8" /><Th>Layer</Th><Th className="text-right">Số polyline kín</Th><Th className="text-right">Diện tích ({r.units.name ?? 'đv'}²)</Th><Th className="text-right">m²</Th></tr></thead>
            <tbody>{r.areas.map((x) => (
              <tr key={x.layer}><Td><Check p={{ kind: 'CLOSED_AREA', layer: x.layer }} /></Td><Td>{x.layer}</Td><Td className="num">{x.count}</Td><Td className="num">{formatNumber(String(x.area))}</Td><Td className="num">{x.areaM2 !== null ? formatNumber(String(x.areaM2)) : '—'}</Td></tr>
            ))}</tbody>
          </Table>
        ))}
        {tab === 'texts' && (r.texts.length === 0 ? <Empty>Không có chữ.</Empty> : (
          <Table className="text-xs">
            <thead><tr><Th>Chữ</Th><Th>Layer</Th><Th>Loại</Th><Th className="text-right">X</Th><Th className="text-right">Y</Th></tr></thead>
            <tbody>{r.texts.map((t, i) => <tr key={i}><Td>{t.text}</Td><Td>{t.layer}</Td><Td>{t.type}</Td><Td className="num">{t.x}</Td><Td className="num">{t.y}</Td></tr>)}</tbody>
          </Table>
        ))}
        {tab === 'dims' && (r.dimensions.length === 0 ? <Empty>Không có kích thước (DIMENSION).</Empty> : (
          <Table className="text-xs">
            <thead><tr><Th>Layer</Th><Th className="text-right">Số đo ({r.units.name ?? 'đv'})</Th><Th>Chữ ghi đè</Th></tr></thead>
            <tbody>{r.dimensions.map((d, i) => <tr key={i}><Td>{d.layer}</Td><Td className="num">{d.measurement !== null ? formatNumber(String(d.measurement)) : '—'}</Td><Td>{d.textOverride ?? ''}</Td></tr>)}</tbody>
          </Table>
        ))}
        {tab === 'layers' && (
          <Table className="text-xs">
            <thead><tr><Th>Layer</Th><Th className="text-right">Số đối tượng</Th><Th>Trạng thái</Th></tr></thead>
            <tbody>{r.layers.map((l) => <tr key={l.name}><Td>{l.name}</Td><Td className="num">{l.entityCount}</Td><Td>{[l.isOff && 'Tắt', l.isFrozen && 'Đóng băng'].filter(Boolean).join(', ')}</Td></tr>)}</tbody>
          </Table>
        )}
        {tab === 'boq' && (a.boqLinks.length === 0 ? <Empty>Chưa có dòng BOQ nào lấy từ kết quả này.</Empty> : (
          <Table className="text-xs">
            <thead><tr><Th>Mã</Th><Th>Hạng mục</Th><Th>Số liệu bản vẽ</Th><Th className="text-right">Khối lượng</Th><Th>Trạng thái</Th></tr></thead>
            <tbody>{a.boqLinks.map((l) => (
              <tr key={l.item.id}>
                <Td className="font-mono">{l.item.code}</Td><Td>{l.item.name}</Td><Td>{l.reference}</Td>
                <Td className="num">{formatNumber(l.item.quantity)} {l.item.unitName ?? ''}</Td>
                <Td>{l.item.deletedAt ? <Badge tone="red">Đã xóa</Badge> : l.item.status === 'APPROVED' ? <Badge tone="green">Đã duyệt</Badge> : <Badge tone="amber">Nháp</Badge>}</Td>
              </tr>
            ))}</tbody>
          </Table>
        ))}
      </CardContent>
      {dialog && (
        <ToBoqDialog projectId={projectId} a={a} toMeter={toMeter} picks={Object.values(picked)} onClose={() => setDialog(false)}
          onSaved={(n) => { setDialog(false); setPicked({}); setDone(n); setTab('boq'); qc.invalidateQueries({ queryKey: ['cad-analysis', id] }); qc.invalidateQueries({ queryKey: ['cad-analyses', projectId] }); qc.invalidateQueries({ queryKey: ['boq', projectId] }); }} />
      )}
    </Card>
  );
}

interface LineForm { name: string; categoryId: string; itemType: BoqItemType; unitName: string; factor: string; factorConfirmed: boolean; note: string }

function ToBoqDialog({ projectId, a, toMeter, picks, onClose, onSaved }: { projectId: string; a: CadAnalysis; toMeter: number | null; picks: Pick[]; onClose: () => void; onSaved: (n: number) => void }) {
  const sheet = useQuery({ queryKey: ['boq', projectId], queryFn: () => api<BoqSheet>(`/projects/${projectId}/boq`), retry: false });
  const cats = sheet.data?.categories ?? [];
  const needsUnit = !toMeter && picks.some((p) => p.kind !== 'BLOCK_COUNT');
  const [unit, setUnit] = useState('');
  const [unitConfirmed, setUnitConfirmed] = useState(false);
  const [forms, setForms] = useState<LineForm[]>(() => picks.map((p) => ({
    name: p.kind === 'BLOCK_COUNT' ? p.block ?? '' : p.kind === 'LAYER_LENGTH' ? `Theo layer ${p.layer}` : `Diện tích layer ${p.layer}`,
    categoryId: '', itemType: 'MATERIAL', unitName: CAD_QUANTITY_KINDS[p.kind].defaultUnit, factor: '', factorConfirmed: false, note: '',
  })));
  const set = (i: number, patch: Partial<LineForm>) => setForms((f) => f.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const effToMeter = toMeter ?? (unit && Number(parseDec(unit)) > 0 ? Number(parseDec(unit)) : null);
  const previews = useMemo(() => picks.map((p) => preview(a.result, p, effToMeter)), [picks, a.result, effToMeter]);
  const save = useMutation({
    mutationFn: () => api<{ items: unknown[] }>(`/projects/${projectId}/cad-analyses/${a.id}/to-boq`, {
      method: 'POST',
      json: {
        lines: picks.map((p, i) => ({
          kind: p.kind, layer: p.layer, block: p.block, categoryId: forms[i].categoryId || cats[0]?.id, itemType: forms[i].itemType, name: forms[i].name,
          unitName: forms[i].unitName, factor: forms[i].factor ? parseDec(forms[i].factor) : undefined, factorConfirmed: forms[i].factorConfirmed, note: forms[i].note,
        })),
        ...(needsUnit ? { unitToMeter: parseDec(unit), unitConfirmed } : {}),
      },
    }),
    onSuccess: (r) => onSaved(r.items.length),
  });

  return (
    <Dialog open onClose={onClose} title="Đưa số liệu bản vẽ vào BOQ" className="max-w-5xl">
      {sheet.isLoading && <Loading />}
      {sheet.error && <p className="text-sm">Dự án chưa có BOQ. <Link className="text-accent hover:underline" href={`/projects/${projectId}/boq`}>Tạo BOQ</Link> rồi quay lại.</p>}
      {sheet.data && cats.length === 0 && <p className="text-sm">BOQ chưa có nhóm hạng mục. <Link className="text-accent hover:underline" href={`/projects/${projectId}/boq`}>Thêm nhóm</Link> rồi quay lại.</p>}
      {sheet.data && cats.length > 0 && (
        <div className="space-y-3">
          <p className="text-xs text-slate-500">
            Khối lượng do máy chủ tính lại từ kết quả phân tích đã lưu (không lấy số từ trình duyệt). Dòng BOQ tạo ở trạng thái <b>nháp</b>, <b>chưa có giá vốn</b>,
            ghi nguồn: file, phiên bản, layer/block. Hệ số (vd. hao hụt, đoạn đi đứng) chỉ áp dụng khi bạn đánh dấu xác nhận. Hạng mục điện sẽ kèm ghi chú “kỹ sư điện phải kiểm tra”.
          </p>
          {needsUnit && (
            <div className="grid items-end gap-3 rounded-md border border-amber-200 bg-amber-50 p-3 md:grid-cols-[220px_1fr]">
              <Field label="Số mét / 1 đơn vị bản vẽ" hint="vd. 0.001 nếu vẽ theo mm"><Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="0.001" /></Field>
              <label className="flex items-center gap-2 text-xs text-amber-900">
                <input type="checkbox" checked={unitConfirmed} onChange={(e) => setUnitConfirmed(e.target.checked)} />
                Tôi xác nhận đơn vị bản vẽ (bản vẽ không ghi đơn vị – chiều dài/diện tích phụ thuộc vào hệ số này)
              </label>
            </div>
          )}
          <Table className="text-xs">
            <thead><tr><Th>Số liệu bản vẽ</Th><Th className="text-right">Xem trước</Th><Th>Tên hạng mục BOQ</Th><Th>Nhóm</Th><Th>Loại</Th><Th>ĐVT</Th><Th>Hệ số</Th></tr></thead>
            <tbody>
              {picks.map((p, i) => (
                <tr key={keyOf(p)}>
                  <Td>{cadLineReference(p.kind, p.layer, p.block)}<div className="text-slate-400">{previews[i].raw}</div></Td>
                  <Td className="num whitespace-nowrap">{previews[i].qty !== null ? `${formatNumber(round4(previews[i].qty! * (forms[i].factor && forms[i].factorConfirmed ? Number(parseDec(forms[i].factor)) || 1 : 1)))} ${forms[i].unitName}` : '—'}</Td>
                  <Td><Input aria-label={`Tên hạng mục ${i + 1}`} value={forms[i].name} onChange={(e) => set(i, { name: e.target.value })} /></Td>
                  <Td>
                    <Select aria-label={`Nhóm ${i + 1}`} value={forms[i].categoryId || cats[0].id} onChange={(e) => set(i, { categoryId: e.target.value })}>
                      {cats.map((c) => <option key={c.id} value={c.id}>{c.discipline.name} / {c.name}</option>)}
                    </Select>
                  </Td>
                  <Td>
                    <Select aria-label={`Loại ${i + 1}`} value={forms[i].itemType} onChange={(e) => set(i, { itemType: e.target.value as BoqItemType })}>
                      {Object.entries(ITEM_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </Select>
                  </Td>
                  <Td><Input aria-label={`ĐVT ${i + 1}`} className="w-16" value={forms[i].unitName} onChange={(e) => set(i, { unitName: e.target.value })} /></Td>
                  <Td>
                    <div className="flex items-center gap-1">
                      <Input aria-label={`Hệ số ${i + 1}`} className="w-16" value={forms[i].factor} placeholder="1" onChange={(e) => set(i, { factor: e.target.value })} />
                      <label className="flex items-center gap-1 whitespace-nowrap"><input type="checkbox" checked={forms[i].factorConfirmed} onChange={(e) => set(i, { factorConfirmed: e.target.checked })} /> xác nhận</label>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {save.error && <ErrorBox error={save.error} />}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Hủy</Button>
            <Button variant="accent" disabled={save.isPending || forms.some((f) => !f.name.trim()) || (needsUnit && (!unit || !unitConfirmed))} onClick={() => save.mutate()}>
              <ArrowRightLeft className="h-4 w-4" /> Tạo {picks.length} dòng BOQ (nháp)
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
