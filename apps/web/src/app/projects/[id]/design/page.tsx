'use client';
import Link from 'next/link';
import { Suspense, use, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Bot, CheckCircle2, Pencil, Plus, Send, ShieldAlert, Trash2, TriangleAlert, XCircle } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatDateTime, formatNumber, parseQty } from '@/lib/format';
import type {
  AiOrigin, AiPoint, BoqItemType, BoqSheet, DesignContent, DesignItem, DesignOption, DesignOptionSummary, DesignPhase, DesignRevision, DesignStatus, Discipline, Project,
} from '@/lib/types';
import { ATTACH_MODE_LABEL, AttachmentPicker, toAttachments, type Attach } from '@/components/ai-attachments';
import { ExportButtons } from '@/components/export-buttons';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';

const STATUS: Record<DesignStatus, { label: string; tone: BadgeTone }> = {
  AI_DRAFT: { label: 'AI soạn nháp', tone: 'blue' },
  PENDING_REVIEW: { label: 'Chờ duyệt', tone: 'amber' },
  APPROVED: { label: 'Đã duyệt', tone: 'green' },
  REJECTED: { label: 'Không duyệt', tone: 'red' },
};
const ORIGIN: Record<AiOrigin, { label: string; tone: BadgeTone }> = {
  EXTRACTED: { label: 'Lấy từ hồ sơ', tone: 'green' },
  USER_INPUT: { label: 'Người dùng nhập', tone: 'navy' },
  INFERRED: { label: 'AI suy luận', tone: 'blue' },
  UNVERIFIED: { label: 'Chưa xác minh', tone: 'amber' },
};
const SECTIONS = [
  ['requirements', 'Yêu cầu / cơ sở thiết kế'], ['solution', 'Giải pháp kỹ thuật'], ['standards', 'Tiêu chuẩn, quy chuẩn áp dụng'],
  ['constructionSteps', 'Biện pháp / trình tự thi công'], ['risks', 'Rủi ro và biện pháp giảm thiểu'], ['engineeringChecks', 'Nội dung kỹ sư phải kiểm tra'],
] as const;
type SectionKey = (typeof SECTIONS)[number][0];
const ITEM_TYPES: Record<BoqItemType, string> = { MATERIAL: 'Vật tư', EQUIPMENT: 'Thiết bị', LABOR: 'Nhân công', CONSUMABLE: 'Vật tư phụ', SERVICE: 'Dịch vụ', WORK_PACKAGE: 'Gói công việc' };
const ACTION: Record<string, string> = { SUBMIT: 'Gửi duyệt', APPROVE: 'Duyệt', REJECT: 'Không duyệt', TRANSFER_BOQ: 'Chuyển sang BOQ' };

function OriginBadge({ o, source }: { o: AiOrigin; source?: string | null }) {
  return <Badge tone={ORIGIN[o].tone} title={source ?? undefined} className="ml-1 shrink-0">{ORIGIN[o].label}{source ? ` · ${source}` : ''}</Badge>;
}

export default function DesignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense fallback={<Loading />}><DesignInner projectId={id} /></Suspense>;
}

function DesignInner({ projectId }: { projectId: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const selected = sp.get('o') ?? '';
  const select = (o: string) => router.replace(`/projects/${projectId}/design${o ? `?o=${o}` : ''}`);
  const project = useQuery({ queryKey: ['project', projectId], queryFn: () => api<Project>(`/projects/${projectId}`) });
  const list = useQuery({ queryKey: ['design-options', projectId], queryFn: () => api<DesignOptionSummary[]>(`/projects/${projectId}/design-options`) });
  const [dialog, setDialog] = useState<'new' | 'ai' | null>(null);
  const approved = list.data?.filter((o) => o.status === 'APPROVED').length ?? 0;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={`/projects/${projectId}`} className="text-xs text-accent hover:underline">← {project.data ? `${project.data.code} – ${project.data.name}` : 'Dự án'}</Link>
          <h1 className="text-xl font-semibold text-navy">Phương án thiết kế</h1>
          <p className="max-w-3xl text-sm text-slate-500">AI chỉ soạn bản nháp khi bạn bấm. Người có thẩm quyền xem, sửa, duyệt (ghi tên). Mỗi lần sửa tạo phiên bản mới. Chỉ phương án đã duyệt mới chuyển được sang BOQ – không có giá; khối lượng phải có cơ sở.</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setDialog('new')}><Plus className="h-4 w-4" /> Phương án mới</Button>
            <Button variant="accent" onClick={() => setDialog('ai')}><Bot className="h-4 w-4" /> AI soạn nháp</Button>
          </div>
          {approved > 0
            ? <ExportButtons path={`/projects/${projectId}/construction-plan/export`} label="Kế hoạch thi công (11.5)" testId="export-plan" />
            : <span className="text-xs text-slate-500">Kế hoạch thi công (11.5): cần ít nhất một phương án đã duyệt</span>}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <Card>
          <CardHeader><CardTitle>Danh sách phương án</CardTitle></CardHeader>
          <CardContent className="space-y-1 p-2" data-testid="design-list">
            {list.isLoading && <Loading />}
            {list.error && <ErrorBox error={list.error} />}
            {list.data?.length === 0 && <p className="p-2 text-xs text-slate-500">Chưa có phương án. Bấm “AI soạn nháp” hoặc “Phương án mới”.</p>}
            {list.data?.map((o) => (
              <button key={o.id} onClick={() => select(o.id)} className={`w-full rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50 ${o.id === selected ? 'bg-accent-50' : ''}`}>
                <div className="flex items-center justify-between gap-1"><span className="font-mono text-xs">{o.code}</span><Badge tone={STATUS[o.status].tone}>{STATUS[o.status].label}</Badge></div>
                <div className="font-medium text-navy">{o.title}</div>
                <div className="text-xs text-slate-400">{o.discipline.name} · R{o.currentRevisionNo}{o.transferredRevisionNo ? ` · đã chuyển BOQ R${o.transferredRevisionNo}` : ''}</div>
              </button>
            ))}
          </CardContent>
        </Card>
        {selected ? <OptionDetail key={selected} projectId={projectId} id={selected} onDeleted={() => select('')} /> : <Card><Empty>Chọn một phương án ở cột trái.</Empty></Card>}
      </div>
      {dialog === 'new' && <NewDialog projectId={projectId} onClose={() => setDialog(null)} onCreated={(o) => { setDialog(null); select(o); }} />}
      {dialog === 'ai' && <AiDraftDialog projectId={projectId} onClose={() => setDialog(null)} onCreated={(o) => { setDialog(null); select(o); }} />}
    </div>
  );
}

function useDisciplines() {
  return useQuery({ queryKey: ['disciplines'], queryFn: () => api<Discipline[]>('/disciplines') });
}

function NewDialog({ projectId, onClose, onCreated }: { projectId: string; onClose: () => void; onCreated: (id: string) => void }) {
  const qc = useQueryClient();
  const ds = useDisciplines();
  const [f, setF] = useState({ disciplineId: '', title: '' });
  const save = useMutation({
    mutationFn: () => api<DesignOption>(`/projects/${projectId}/design-options`, { method: 'POST', json: f }),
    onSuccess: (o) => { qc.invalidateQueries({ queryKey: ['design-options', projectId] }); onCreated(o.id); },
  });
  return (
    <Dialog open onClose={onClose} title="Phương án thiết kế mới (nhập thủ công)">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Bộ môn"><Select aria-label="Bộ môn" value={f.disciplineId} onChange={(e) => setF({ ...f, disciplineId: e.target.value })} required><option value="">— Chọn —</option>{ds.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        <Field label="Tên phương án"><Input aria-label="Tên phương án" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required /></Field>
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={save.isPending}>Tạo</Button></div>
      </form>
    </Dialog>
  );
}

function AiDraftDialog({ projectId, onClose, onCreated }: { projectId: string; onClose: () => void; onCreated: (id: string) => void }) {
  const qc = useQueryClient();
  const ds = useDisciplines();
  const [f, setF] = useState({ disciplineId: '', title: '', instructions: '' });
  const [attach, setAttach] = useState<Record<string, Attach>>({});
  const [confidential, setConfidential] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: (confirm: boolean) => api<{ option: DesignOption; rejected: number; quantityDropped: number }>(`/projects/${projectId}/design-options/ai-draft`, {
      method: 'POST', json: { ...f, attachments: toAttachments(attach), confirmConfidential: confirm },
    }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['design-options', projectId] }); onCreated(r.option.id); },
    onError: (e) => { if (e instanceof ApiError && e.body?.code === 'CONFIDENTIAL_CONFIRM_REQUIRED') setConfidential(e.message); },
  });
  const showError = run.error && !(run.error instanceof ApiError && run.error.body?.code === 'CONFIDENTIAL_CONFIRM_REQUIRED');
  return (
    <Dialog open onClose={onClose} title="AI soạn nháp phương án thiết kế" className="max-w-3xl">
      <form className="grid gap-3 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run.mutate(false); }}>
        <div className="space-y-3">
          <Field label="Bộ môn"><Select aria-label="Bộ môn" value={f.disciplineId} onChange={(e) => setF({ ...f, disciplineId: e.target.value })} required><option value="">— Chọn —</option>{ds.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
          <Field label="Tên phương án"><Input aria-label="Tên phương án" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required /></Field>
          <Field label="Yêu cầu cho AI" hint="Mô tả phạm vi, điều kiện hiện trạng, yêu cầu của khách hàng…"><Textarea aria-label="Yêu cầu cho AI" value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} className="min-h-[120px]" required /></Field>
          <p className="text-xs text-slate-500">AI không ghi giá. Khối lượng không nêu cơ sở sẽ bị bỏ. Nội dung điện luôn được gắn “kỹ sư phải kiểm tra”. Kết quả là bản nháp – phải được người dùng xem và gửi duyệt.</p>
        </div>
        <div><p className="mb-1 text-sm font-medium text-navy">Tài liệu gửi kèm</p><AttachmentPicker projectId={projectId} value={attach} onChange={setAttach} /></div>
        {showError && <ErrorBox error={run.error} className="md:col-span-2" />}
        <div className="flex justify-end gap-2 md:col-span-2">
          <Button type="button" variant="outline" onClick={onClose}>Hủy</Button>
          <Button type="submit" disabled={run.isPending}><Bot className="h-4 w-4" />{run.isPending ? 'AI đang soạn...' : 'Gửi cho AI'}</Button>
        </div>
      </form>
      <Dialog open={!!confidential} onClose={() => setConfidential(null)} title="Gửi tài liệu mật ra AI bên ngoài?">
        <div className="flex gap-2 text-sm"><ShieldAlert className="h-5 w-5 shrink-0 text-red-600" /><p>{confidential}</p></div>
        <p className="mt-2 text-xs text-slate-500">Nội dung tài liệu sẽ rời khỏi máy chủ công ty. Việc gửi được ghi vào nhật ký.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfidential(null)}>Không gửi</Button>
          <Button variant="destructive" onClick={() => { setConfidential(null); run.mutate(true); }} disabled={run.isPending}>Tôi xác nhận gửi</Button>
        </div>
      </Dialog>
    </Dialog>
  );
}

function OptionDetail({ projectId, id, onDeleted }: { projectId: string; id: string; onDeleted: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['design-option', id], queryFn: () => api<DesignOption>(`/projects/${projectId}/design-options/${id}`) });
  const [revNo, setRevNo] = useState<number | null>(null);
  const [dialog, setDialog] = useState<'edit' | 'decide' | 'boq' | 'delete' | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['design-option', id] }); qc.invalidateQueries({ queryKey: ['design-options', projectId] }); };
  const submit = useMutation({ mutationFn: (v: number) => api(`/projects/${projectId}/design-options/${id}/submit`, { method: 'POST', json: { expectedVersion: v } }), onSuccess: refresh });
  if (q.isLoading) return <Card><Loading /></Card>;
  if (q.error || !q.data) return <Card><ErrorBox error={q.error} className="m-3" /></Card>;
  const o = q.data;
  const rev = o.revisions.find((r) => r.revisionNo === (revNo ?? o.currentRevisionNo)) ?? o.revisions[0];
  const isCurrent = rev.revisionNo === o.currentRevisionNo;
  const canTransfer = o.status === 'APPROVED' && o.approvedRevisionNo === o.currentRevisionNo && o.transferredRevisionNo !== o.currentRevisionNo;
  return (
    <Card data-testid="design-detail">
      <CardHeader className="flex-wrap gap-2">
        <div>
          <CardTitle>{o.code} – {o.title}</CardTitle>
          <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-slate-500">
            <Badge tone={STATUS[o.status].tone} data-testid="design-status">{STATUS[o.status].label}</Badge>
            <span>{o.discipline.name}</span>
            <span>· Phiên bản</span>
            <Select className="h-7 w-auto py-0 text-xs" value={rev.revisionNo} onChange={(e) => setRevNo(Number(e.target.value))} aria-label="Phiên bản">
              {o.revisions.map((r) => <option key={r.revisionNo} value={r.revisionNo}>R{r.revisionNo} · {r.source === 'AI' ? 'AI' : 'người dùng'} · {formatDateTime(r.createdAt)}{r.revisionNo === o.approvedRevisionNo ? ' · đã duyệt' : ''}</option>)}
            </Select>
            {o.approvedRevisionNo && <span>· Đã duyệt R{o.approvedRevisionNo}</span>}
            {o.transferredRevisionNo && <span>· Đã chuyển BOQ R{o.transferredRevisionNo}</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {isCurrent && <Button size="sm" variant="outline" onClick={() => setDialog('edit')}><Pencil className="h-3.5 w-3.5" /> Sửa (tạo phiên bản mới)</Button>}
          {(o.status === 'AI_DRAFT' || o.status === 'REJECTED') && <Button size="sm" onClick={() => submit.mutate(o.version)} disabled={submit.isPending}><Send className="h-3.5 w-3.5" /> Gửi duyệt</Button>}
          {o.status === 'PENDING_REVIEW' && <Button size="sm" variant="accent" onClick={() => setDialog('decide')}><CheckCircle2 className="h-3.5 w-3.5" /> Duyệt / Không duyệt</Button>}
          {canTransfer && <Button size="sm" variant="accent" onClick={() => setDialog('boq')}><ArrowRightLeft className="h-3.5 w-3.5" /> Chuyển sang BOQ</Button>}
          <Button size="sm" variant="ghost" onClick={() => setDialog('delete')} aria-label="Xóa phương án"><Trash2 className="h-4 w-4 text-red-600" /></Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 p-4">
        {submit.error && <ErrorBox error={submit.error} />}
        {o.status === 'AI_DRAFT' && <p className="rounded border border-accent-100 bg-accent-50 p-2 text-xs text-accent-700">Bản nháp do AI soạn – hãy đọc kỹ, sửa nếu cần, rồi bấm “Gửi duyệt”. AI không duyệt phương án.</p>}
        <RevisionMeta rev={rev} />
        <ContentView c={rev.content} />
        <ExportButtons path={`/projects/${projectId}/design-options/${id}/export`} body={{ revisionNo: rev.revisionNo }} label={`Thuyết minh kỹ thuật 11.1 (R${rev.revisionNo}${rev.revisionNo === o.approvedRevisionNo && o.status === 'APPROVED' ? '' : ' – bản nháp'})`} testId="export-proposal" />
        <div>
          <p className="text-sm font-semibold text-navy">Lịch sử duyệt</p>
          {o.approvals.length === 0 ? <p className="text-xs text-slate-500">Chưa có.</p> : (
            <ul className="mt-1 space-y-1 text-xs" data-testid="design-approvals">
              {o.approvals.map((a) => <li key={a.id}>{formatDateTime(a.createdAt)} · <b>{ACTION[a.action] ?? a.action}</b> R{a.revisionNo}{a.approverName ? ` · ${a.approverName}` : ''}{a.note ? ` · ${a.note}` : ''}</li>)}
            </ul>
          )}
        </div>
      </CardContent>
      {dialog === 'edit' && <EditDialog projectId={projectId} o={o} rev={rev} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); setRevNo(null); refresh(); }} />}
      {dialog === 'decide' && <DecideDialog projectId={projectId} o={o} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refresh(); }} />}
      {dialog === 'boq' && <ToBoqDialog projectId={projectId} o={o} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refresh(); qc.invalidateQueries({ queryKey: ['boq', projectId] }); }} />}
      {dialog === 'delete' && <DeleteDialog projectId={projectId} o={o} onClose={() => setDialog(null)} onDeleted={() => { qc.invalidateQueries({ queryKey: ['design-options', projectId] }); onDeleted(); }} />}
    </Card>
  );
}

function RevisionMeta({ rev }: { rev: DesignRevision }) {
  return (
    <div className="text-xs text-slate-500">
      R{rev.revisionNo} · {rev.source === 'AI' ? <>AI soạn ({rev.providerCode} · {rev.modelId})</> : 'Người dùng nhập/sửa'} · {formatDateTime(rev.createdAt)}{rev.note ? ` · ${rev.note}` : ''}
      {rev.attachments?.length > 0 && (
        <ul className="mt-1">{rev.attachments.map((a) => <li key={a.documentId}>📎 {a.fileName} (v{a.versionNo}) · {ATTACH_MODE_LABEL[a.mode]}{a.pages.length ? ` · trang ${a.pages.join(', ')}` : ''}{a.notes.map((n) => <span key={n} className="block text-amber-700">{n}</span>)}</li>)}</ul>
      )}
    </div>
  );
}

function ContentView({ c }: { c: DesignContent }) {
  return (
    <div className="space-y-4" data-testid="design-content">
      {c.summary && <p className="text-sm">{c.summary}</p>}
      {c.engineeringChecks.length > 0 && (
        <div className="rounded border border-amber-200 bg-amber-50 p-3" data-testid="engineering-checks">
          <p className="flex items-center gap-1 text-sm font-semibold text-amber-800"><TriangleAlert className="h-4 w-4" /> Nội dung kỹ sư phải kiểm tra</p>
          <ul className="mt-1 space-y-1">{c.engineeringChecks.map((p, i) => <li key={i} className="flex items-start justify-between gap-1 text-sm"><span>• {p.text}</span><OriginBadge o={p.origin} source={p.source} /></li>)}</ul>
        </div>
      )}
      {SECTIONS.filter(([k]) => k !== 'engineeringChecks' && c[k].length).map(([k, label]) => (
        <div key={k}>
          <p className="text-sm font-semibold text-navy">{label}</p>
          <ul className="mt-1 space-y-1">{c[k].map((p, i) => <li key={i} className="flex items-start justify-between gap-1 text-sm"><span>• {p.text}</span><OriginBadge o={p.origin} source={p.source} /></li>)}</ul>
        </div>
      ))}
      <div>
        <p className="text-sm font-semibold text-navy">Thiết bị, vật tư chính <span className="font-normal text-slate-500">(không có giá)</span></p>
        {c.items.length === 0 ? <p className="text-xs text-slate-500">Chưa có hạng mục.</p> : (
          <Table data-testid="design-items">
            <thead><tr><Th>#</Th><Th>Hạng mục</Th><Th>Loại</Th><Th>ĐVT</Th><Th className="text-right">Khối lượng</Th><Th>Cơ sở / nguồn</Th></tr></thead>
            <tbody>{c.items.map((it, i) => (
              <tr key={i}>
                <Td>{i + 1}</Td>
                <Td><span className="font-medium">{it.name}</span>{it.spec && <div className="text-xs text-slate-500">{it.spec}</div>}</Td>
                <Td className="text-xs">{ITEM_TYPES[it.itemType]}</Td>
                <Td className="text-xs">{it.unit ?? '—'}</Td>
                <Td className="num text-right">{it.quantity ? formatNumber(it.quantity) : <span className="text-xs text-amber-700">chưa có</span>}</Td>
                <Td className="text-xs">{it.quantityBasis}<OriginBadge o={it.origin} source={it.source} /></Td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </div>
      {c.schedule.length > 0 && (
        <div>
          <p className="text-sm font-semibold text-navy">Tiến độ dự kiến</p>
          <ul className="mt-1 space-y-1">{c.schedule.map((s, i) => <li key={i} className="flex items-start justify-between gap-1 text-sm"><span>{i + 1}. {s.phase} – {s.durationDays ? `${s.durationDays} ngày` : <span className="text-amber-700">chưa xác định</span>}{s.note ? ` (${s.note})` : ''}</span><OriginBadge o={s.origin} /></li>)}</ul>
        </div>
      )}
    </div>
  );
}

// ───────── Sửa nội dung → phiên bản mới ─────────
const emptyPoint = (): AiPoint => ({ text: '', origin: 'USER_INPUT', source: null });
const emptyItem = (): DesignItem => ({ name: '', spec: null, itemType: 'MATERIAL', unit: null, quantity: null, quantityBasis: null, origin: 'USER_INPUT', source: null });
const emptyPhase = (): DesignPhase => ({ phase: '', durationDays: null, note: null, origin: 'USER_INPUT' });
const nz = (s: string) => (s.trim() ? s : null);

function EditDialog({ projectId, o, rev, onClose, onSaved }: { projectId: string; o: DesignOption; rev: DesignRevision; onClose: () => void; onSaved: () => void }) {
  const [c, setC] = useState<DesignContent>(() => structuredClone(rev.content));
  const [note, setNote] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const clean: DesignContent = {
        ...c,
        ...Object.fromEntries(SECTIONS.map(([k]) => [k, c[k].filter((p) => p.text.trim())])),
        items: c.items.filter((i) => i.name.trim()).map((i) => ({ ...i, quantity: i.quantity ? parseQty(i.quantity) : null })),
        schedule: c.schedule.filter((s) => s.phase.trim()),
      } as DesignContent;
      return api(`/projects/${projectId}/design-options/${o.id}`, { method: 'PUT', json: { expectedVersion: o.version, content: clean, note } });
    },
    onSuccess: onSaved,
  });
  const setPoints = (k: SectionKey, pts: AiPoint[]) => setC({ ...c, [k]: pts });
  const setItem = (i: number, patch: Partial<DesignItem>) => setC({ ...c, items: c.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const setPhase = (i: number, patch: Partial<DesignPhase>) => setC({ ...c, schedule: c.schedule.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  return (
    <Dialog open onClose={onClose} title={`Sửa ${o.code} → tạo phiên bản R${o.currentRevisionNo + 1}`} className="max-w-5xl">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const bad = c.items.find((i) => i.name.trim() && i.quantity && !i.quantityBasis?.trim());
        if (bad) { setLocalError(`Hạng mục “${bad.name}” có khối lượng nhưng chưa ghi cơ sở.`); return; }
        setLocalError(null);
        save.mutate();
      }}>
        <Field label="Tóm tắt phương án"><Textarea aria-label="Tóm tắt phương án" value={c.summary} onChange={(e) => setC({ ...c, summary: e.target.value })} className="min-h-[60px]" /></Field>
        {SECTIONS.map(([k, label]) => (
          <div key={k}>
            <div className="flex items-center justify-between"><p className="text-sm font-semibold text-navy">{label}</p><Button type="button" size="sm" variant="ghost" onClick={() => setPoints(k, [...c[k], emptyPoint()])}>+ Thêm dòng</Button></div>
            {c[k].map((p, i) => (
              <div key={i} className="mt-1 grid grid-cols-[minmax(0,1fr)_150px_180px_32px] gap-1">
                <Input aria-label={`${label} ${i + 1}`} value={p.text} onChange={(e) => setPoints(k, c[k].map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
                <Select aria-label="Nguồn" value={p.origin} onChange={(e) => setPoints(k, c[k].map((x, j) => (j === i ? { ...x, origin: e.target.value as AiOrigin } : x)))}>{Object.entries(ORIGIN).map(([ok, v]) => <option key={ok} value={ok}>{v.label}</option>)}</Select>
                <Input aria-label="Tham chiếu" placeholder="file, trang…" value={p.source ?? ''} onChange={(e) => setPoints(k, c[k].map((x, j) => (j === i ? { ...x, source: nz(e.target.value) } : x)))} />
                <Button type="button" size="icon" variant="ghost" onClick={() => setPoints(k, c[k].filter((_, j) => j !== i))} aria-label="Xóa dòng"><XCircle className="h-4 w-4" /></Button>
              </div>
            ))}
          </div>
        ))}
        <div>
          <div className="flex items-center justify-between"><p className="text-sm font-semibold text-navy">Thiết bị, vật tư chính (không có giá)</p><Button type="button" size="sm" variant="ghost" onClick={() => setC({ ...c, items: [...c.items, emptyItem()] })}>+ Thêm hạng mục</Button></div>
          {c.items.map((it, i) => (
            <div key={i} className="mt-1 grid grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_110px_70px_90px_minmax(0,1.2fr)_32px] gap-1">
              <Input aria-label={`Tên hạng mục ${i + 1}`} placeholder="Tên" value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} />
              <Input aria-label={`Thông số ${i + 1}`} placeholder="Thông số" value={it.spec ?? ''} onChange={(e) => setItem(i, { spec: nz(e.target.value) })} />
              <Select aria-label="Loại" value={it.itemType} onChange={(e) => setItem(i, { itemType: e.target.value as BoqItemType })}>{Object.entries(ITEM_TYPES).map(([tk, v]) => <option key={tk} value={tk}>{v}</option>)}</Select>
              <Input aria-label={`ĐVT ${i + 1}`} placeholder="ĐVT" value={it.unit ?? ''} onChange={(e) => setItem(i, { unit: nz(e.target.value) })} />
              <Input aria-label={`Khối lượng ${i + 1}`} placeholder="KL" inputMode="decimal" value={it.quantity ?? ''} onChange={(e) => setItem(i, { quantity: nz(e.target.value), origin: 'USER_INPUT' })} />
              <Input aria-label={`Cơ sở khối lượng ${i + 1}`} placeholder="Cơ sở KL (bắt buộc nếu có KL)" value={it.quantityBasis ?? ''} onChange={(e) => setItem(i, { quantityBasis: nz(e.target.value), origin: 'USER_INPUT' })} />
              <Button type="button" size="icon" variant="ghost" onClick={() => setC({ ...c, items: c.items.filter((_, j) => j !== i) })} aria-label="Xóa hạng mục"><XCircle className="h-4 w-4" /></Button>
            </div>
          ))}
        </div>
        <div>
          <div className="flex items-center justify-between"><p className="text-sm font-semibold text-navy">Tiến độ dự kiến</p><Button type="button" size="sm" variant="ghost" onClick={() => setC({ ...c, schedule: [...c.schedule, emptyPhase()] })}>+ Thêm giai đoạn</Button></div>
          {c.schedule.map((s, i) => (
            <div key={i} className="mt-1 grid grid-cols-[minmax(0,1fr)_100px_minmax(0,1fr)_32px] gap-1">
              <Input aria-label={`Giai đoạn ${i + 1}`} value={s.phase} onChange={(e) => setPhase(i, { phase: e.target.value })} />
              <Input aria-label={`Số ngày ${i + 1}`} placeholder="ngày" inputMode="numeric" value={s.durationDays ?? ''} onChange={(e) => setPhase(i, { durationDays: /^\d+$/.test(e.target.value) && Number(e.target.value) > 0 ? Number(e.target.value) : null })} />
              <Input aria-label={`Ghi chú giai đoạn ${i + 1}`} value={s.note ?? ''} onChange={(e) => setPhase(i, { note: nz(e.target.value) })} />
              <Button type="button" size="icon" variant="ghost" onClick={() => setC({ ...c, schedule: c.schedule.filter((_, j) => j !== i) })} aria-label="Xóa giai đoạn"><XCircle className="h-4 w-4" /></Button>
            </div>
          ))}
        </div>
        <Field label="Ghi chú phiên bản"><Input aria-label="Ghi chú phiên bản" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <p className="text-xs text-slate-500">Lưu tạo phiên bản mới (phiên bản cũ giữ nguyên). Phương án đã duyệt sẽ quay về “Chờ duyệt”. Nội dung điện luôn được hệ thống gắn dòng “kỹ sư phải kiểm tra”.</p>
        {localError && <ErrorBox error={new Error(localError)} />}
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={save.isPending}>Lưu phiên bản mới</Button></div>
      </form>
    </Dialog>
  );
}

function DecideDialog({ projectId, o, onClose, onSaved }: { projectId: string; o: DesignOption; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ approverName: '', note: '' });
  const [localError, setLocalError] = useState<string | null>(null);
  const decide = (d: 'APPROVE' | 'REJECT') => {
    if (f.approverName.trim().length < 2) { setLocalError('Nhập tên người duyệt'); return; }
    if (d === 'REJECT' && !f.note.trim()) { setLocalError('Ghi lý do không duyệt'); return; }
    setLocalError(null);
    save.mutate(d);
  };
  const save = useMutation({
    mutationFn: (decision: 'APPROVE' | 'REJECT') => api(`/projects/${projectId}/design-options/${o.id}/decision`, { method: 'POST', json: { expectedVersion: o.version, decision, ...f } }),
    onSuccess: onSaved,
  });
  const hasElec = o.revisions[0].content.engineeringChecks.length > 0;
  return (
    <Dialog open onClose={onClose} title={`Duyệt ${o.code} R${o.currentRevisionNo}`}>
      <div className="space-y-3">
        {hasElec && <p className="rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">Phương án có nội dung kỹ sư phải kiểm tra (điện…). Chỉ duyệt khi kỹ sư đã tính toán/kiểm tra.</p>}
        <Field label="Người duyệt (họ tên)"><Input aria-label="Người duyệt" value={f.approverName} onChange={(e) => setF({ ...f, approverName: e.target.value })} /></Field>
        <Field label="Ghi chú / lý do (bắt buộc khi không duyệt)"><Textarea aria-label="Ghi chú duyệt" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} className="min-h-[60px]" /></Field>
        {localError && <ErrorBox error={new Error(localError)} />}
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Hủy</Button>
          <Button variant="destructive" disabled={save.isPending} onClick={() => decide('REJECT')}>Không duyệt</Button>
          <Button variant="accent" disabled={save.isPending} onClick={() => decide('APPROVE')}>Duyệt</Button>
        </div>
      </div>
    </Dialog>
  );
}

function ToBoqDialog({ projectId, o, onClose, onSaved }: { projectId: string; o: DesignOption; onClose: () => void; onSaved: () => void }) {
  const sheet = useQuery({ queryKey: ['boq', projectId], queryFn: () => api<BoqSheet>(`/projects/${projectId}/boq`), retry: false });
  const cats = (sheet.data?.categories ?? []).filter((c) => c.disciplineId === o.disciplineId);
  const items = o.revisions.find((r) => r.revisionNo === o.currentRevisionNo)!.content.items;
  const [categoryId, setCategoryId] = useState('');
  const [rows, setRows] = useState(() => items.map((it) => ({ on: true, quantity: it.quantity ?? '', quantityBasis: it.quantityBasis ?? '' })));
  const [localError, setLocalError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api(`/projects/${projectId}/design-options/${o.id}/to-boq`, {
      method: 'POST',
      json: {
        expectedVersion: o.version, categoryId,
        items: rows.map((r, index) => ({ index, ...r })).filter((r) => r.on).map((r) => ({ index: r.index, quantity: r.quantity.trim() ? parseQty(r.quantity) : null, quantityBasis: r.quantityBasis.trim() || null })),
      },
    }),
    onSuccess: onSaved,
  });
  return (
    <Dialog open onClose={onClose} title={`Chuyển ${o.code} R${o.currentRevisionNo} sang BOQ`} className="max-w-4xl">
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        if (!rows.some((r) => r.on)) { setLocalError('Chọn ít nhất một hạng mục'); return; }
        const bad = rows.findIndex((r) => r.on && r.quantity.trim() && !r.quantityBasis.trim());
        if (bad >= 0) { setLocalError(`Hạng mục #${bad + 1}: có khối lượng thì phải ghi cơ sở`); return; }
        setLocalError(null);
        save.mutate();
      }}>
        {sheet.error && <p className="text-sm text-red-700">Dự án chưa có BOQ. <Link href={`/projects/${projectId}/boq`} className="text-accent hover:underline">Tạo BOQ</Link> trước.</p>}
        <Field label={`Nhóm BOQ (bộ môn ${o.discipline.name})`} hint={sheet.data && cats.length === 0 ? 'BOQ chưa có nhóm thuộc bộ môn này – tạo nhóm trong trang BOQ trước' : undefined}>
          <Select aria-label="Nhóm BOQ" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required><option value="">— Chọn —</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}</Select>
        </Field>
        <Table>
          <thead><tr><Th /><Th>Hạng mục</Th><Th>ĐVT</Th><Th>Khối lượng</Th><Th>Cơ sở khối lượng</Th></tr></thead>
          <tbody>{items.map((it, i) => (
            <tr key={i}>
              <Td><input type="checkbox" aria-label={`Chọn ${it.name}`} checked={rows[i].on} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, on: e.target.checked } : r)))} /></Td>
              <Td><span className="font-medium">{it.name}</span><OriginBadge o={it.origin} /></Td>
              <Td className="text-xs">{it.unit ?? '—'}</Td>
              <Td><Input className="w-28" aria-label={`Khối lượng chuyển ${i + 1}`} inputMode="decimal" placeholder="để trống nếu chưa có" value={rows[i].quantity} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, quantity: e.target.value } : r)))} /></Td>
              <Td><Input aria-label={`Cơ sở chuyển ${i + 1}`} value={rows[i].quantityBasis} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, quantityBasis: e.target.value } : r)))} /></Td>
            </tr>
          ))}</tbody>
        </Table>
        <p className="text-xs text-slate-500">Dòng BOQ tạo ra có nguồn “Phương án thiết kế”, trạng thái nháp, CHƯA có giá vốn (chọn nguồn giá trong BOQ). Mỗi phiên bản chỉ chuyển một lần.</p>
        {localError && <ErrorBox error={new Error(localError)} />}
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={save.isPending || !categoryId}>Chuyển sang BOQ</Button></div>
      </form>
    </Dialog>
  );
}

function DeleteDialog({ projectId, o, onClose, onDeleted }: { projectId: string; o: DesignOption; onClose: () => void; onDeleted: () => void }) {
  const del = useMutation({ mutationFn: () => api(`/projects/${projectId}/design-options/${o.id}?confirm=true`, { method: 'DELETE' }), onSuccess: onDeleted });
  return (
    <Dialog open onClose={onClose} title="Xóa phương án?">
      <p className="text-sm">Xóa <b>{o.code} – {o.title}</b>? Phương án bị ẩn khỏi danh sách; lịch sử phiên bản, duyệt và các dòng BOQ đã chuyển vẫn giữ nguyên.</p>
      {del.error && <ErrorBox error={del.error} className="mt-2" />}
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Hủy</Button><Button variant="destructive" disabled={del.isPending} onClick={() => del.mutate()}>Xóa</Button></div>
    </Dialog>
  );
}
