'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, FileText, ImageIcon, Lock, Plus, Send, ShieldAlert, Trash2, User } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type {
  AiBoqPayload, AiConversation, AiConversationDetail, AiMessage, AiOrigin, AiPoint, AiSendResponse, AiSuggestion, AiTask, BoqItemType, BoqSheet, Paged, Project, ProjectDocument,
} from '@/lib/types';
import { PageHeader } from '@/components/page-header';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';

const ORIGIN: Record<AiOrigin, { label: string; tone: BadgeTone }> = {
  EXTRACTED: { label: 'Lấy từ hồ sơ', tone: 'green' },
  USER_INPUT: { label: 'Người dùng nhập', tone: 'navy' },
  INFERRED: { label: 'AI suy luận', tone: 'blue' },
  UNVERIFIED: { label: 'Chưa xác minh', tone: 'amber' },
};
const TASKS: Record<AiTask, string> = { CHAT: 'Hỏi đáp', ANALYZE: 'Phân tích yêu cầu dự án', BOQ_SUGGEST: 'Đề xuất hạng mục BOQ' };
const SECTIONS: [string, string][] = [
  ['summary', 'Tóm tắt yêu cầu khách hàng'], ['scope', 'Phạm vi dự án'], ['categories', 'Nhóm hạng mục'], ['missingInfo', 'Thông tin còn thiếu'],
  ['surveyQuestions', 'Câu hỏi cần khảo sát'], ['proposals', 'Đề xuất phương án triển khai'], ['risks', 'Rủi ro'], ['schedule', 'Tiến độ sơ bộ'],
];
const ITEM_TYPES: Record<BoqItemType, string> = { MATERIAL: 'Vật tư', EQUIPMENT: 'Thiết bị', LABOR: 'Nhân công', CONSUMABLE: 'Vật tư phụ', SERVICE: 'Dịch vụ', WORK_PACKAGE: 'Gói công việc' };

type Attach = { mode: 'TEXT' | 'IMAGE'; pages: string };
const parsePages = (s: string) => [...new Set(s.split(/[,\s]+/).map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))];

function OriginBadge({ o, source }: { o: AiOrigin; source?: string | null }) {
  return <Badge tone={ORIGIN[o].tone} title={source ?? undefined} className="ml-1 shrink-0">{ORIGIN[o].label}{source ? ` · ${source}` : ''}</Badge>;
}

export default function AiAssistantPage() {
  return <Suspense fallback={<Loading />}><AssistantInner /></Suspense>;
}

function AssistantInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const projectId = sp.get('projectId') ?? '';
  const convId = sp.get('c') ?? '';
  const go = (p: string, c?: string) => router.replace(`/ai-assistant?projectId=${p}${c ? `&c=${c}` : ''}`);
  const projects = useQuery({ queryKey: ['projects', 'ai-index'], queryFn: () => api<Paged<Project>>('/projects?pageSize=200') });
  return (
    <div className="space-y-4">
      <PageHeader title="AI Project Assistant" description="Hỏi đáp, phân tích hồ sơ và đề xuất hạng mục BOQ theo dự án. Kết quả AI là bản nháp – mọi đề xuất phải được người dùng duyệt. AI không đưa giá vốn." />
      <div className="flex items-center gap-2">
        <Select className="max-w-md" value={projectId} onChange={(e) => go(e.target.value)} aria-label="Chọn dự án">
          <option value="">— Chọn dự án —</option>
          {projects.data?.items.map((p) => <option key={p.id} value={p.id}>{p.code} – {p.name}</option>)}
        </Select>
        <Link href="/ai-config" className="text-xs text-accent hover:underline">Cấu hình AI</Link>
      </div>
      {projects.error && <ErrorBox error={projects.error} />}
      {!projectId ? <Card><Empty>Chọn dự án để bắt đầu.</Empty></Card> : <Workspace key={projectId} projectId={projectId} convId={convId} onConv={(c) => go(projectId, c)} />}
    </div>
  );
}

function Workspace({ projectId, convId, onConv }: { projectId: string; convId: string; onConv: (c: string) => void }) {
  const qc = useQueryClient();
  const convs = useQuery({ queryKey: ['ai-convs', projectId], queryFn: () => api<AiConversation[]>(`/ai/conversations?projectId=${projectId}`) });
  const docs = useQuery({ queryKey: ['documents', projectId], queryFn: () => api<ProjectDocument[]>(`/projects/${projectId}/documents`) });
  const conv = useQuery({ queryKey: ['ai-conv', convId], queryFn: () => api<AiConversationDetail>(`/ai/conversations/${convId}`), enabled: !!convId });
  const [title, setTitle] = useState('');
  const [attach, setAttach] = useState<Record<string, Attach>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const create = useMutation({
    mutationFn: () => api<AiConversation>('/ai/conversations', { method: 'POST', json: { projectId, title: title || `Hội thoại ${new Date().toLocaleString('vi-VN')}` } }),
    onSuccess: (c) => { setTitle(''); qc.invalidateQueries({ queryKey: ['ai-convs', projectId] }); onConv(c.id); },
  });
  const del = useMutation({
    mutationFn: () => api(`/ai/conversations/${convId}?confirm=true`, { method: 'DELETE' }),
    onSuccess: () => { setConfirmDelete(false); qc.invalidateQueries({ queryKey: ['ai-convs', projectId] }); onConv(''); },
  });
  const usable = (docs.data ?? []).filter((d) => d.latestVersion && ['pdf', 'png', 'jpg', 'jpeg'].includes(d.latestVersion.extension));
  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)_340px]">
      {/* Cột trái: hội thoại + tài liệu */}
      <div className="space-y-4">
        <Card>
          <CardHeader><CardTitle>Hội thoại</CardTitle></CardHeader>
          <CardContent className="space-y-2 p-3">
            <div className="flex gap-1">
              <Input placeholder="Tiêu đề hội thoại mới" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Tiêu đề hội thoại" />
              <Button size="icon" onClick={() => create.mutate()} disabled={create.isPending} aria-label="Tạo hội thoại"><Plus className="h-4 w-4" /></Button>
            </div>
            {create.error && <ErrorBox error={create.error} />}
            {convs.isLoading && <Loading />}
            {convs.data?.length === 0 && <p className="text-xs text-slate-500">Chưa có hội thoại.</p>}
            <ul className="space-y-1">
              {convs.data?.map((c) => (
                <li key={c.id}>
                  <button onClick={() => onConv(c.id)} className={`w-full rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50 ${c.id === convId ? 'bg-accent-50 font-medium text-navy' : ''}`}>
                    {c.title}<div className="text-xs font-normal text-slate-400">{c._count?.messages ?? 0} tin · {formatDateTime(c.updatedAt)}</div>
                  </button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Tài liệu gửi kèm</CardTitle></CardHeader>
          <CardContent className="space-y-2 p-3">
            <p className="text-xs text-slate-500">Chỉ gửi khi bạn chọn và bấm gửi. PDF: gửi chữ trích từ trang, hoặc ảnh trang (cần model đọc ảnh). Tài liệu <Lock className="inline h-3 w-3 text-red-600" /> mật sẽ hỏi xác nhận trước khi gửi ra AI bên ngoài.</p>
            {docs.isLoading && <Loading />}
            {usable.length === 0 && !docs.isLoading && <p className="text-xs text-slate-500">Dự án chưa có PDF/ảnh. <Link className="text-accent hover:underline" href={`/projects/${projectId}`}>Tải hồ sơ</Link></p>}
            {usable.map((d) => {
              const a = attach[d.id];
              const isImg = d.latestVersion!.extension !== 'pdf';
              return (
                <div key={d.id} className="rounded border border-slate-100 p-2 text-sm">
                  <label className="flex items-start gap-2">
                    <input type="checkbox" checked={!!a} aria-label={`Gửi kèm ${d.title}`} onChange={(e) => setAttach((s) => {
                      const n = { ...s };
                      if (e.target.checked) n[d.id] = { mode: isImg ? 'IMAGE' : 'TEXT', pages: '' }; else delete n[d.id];
                      return n;
                    })} />
                    <span className="min-w-0">
                      {isImg ? <ImageIcon className="mr-1 inline h-3.5 w-3.5" /> : <FileText className="mr-1 inline h-3.5 w-3.5" />}
                      {d.title}{d.isConfidential && <Lock className="ml-1 inline h-3.5 w-3.5 text-red-600" aria-label="Tài liệu mật" />}
                      <span className="block text-xs text-slate-400">v{d.latestVersion!.versionNo} · {d.latestVersion!.originalFileName}</span>
                    </span>
                  </label>
                  {a && !isImg && (
                    <div className="mt-2 grid grid-cols-2 gap-1">
                      <Select value={a.mode} onChange={(e) => setAttach({ ...attach, [d.id]: { ...a, mode: e.target.value as Attach['mode'] } })} aria-label="Cách gửi">
                        <option value="TEXT">Chữ trích</option><option value="IMAGE">Ảnh trang</option>
                      </Select>
                      <Input placeholder="Trang: 1,2" value={a.pages} onChange={(e) => setAttach({ ...attach, [d.id]: { ...a, pages: e.target.value } })} aria-label="Trang" />
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Cột giữa: hội thoại */}
      <Card className="flex min-h-[560px] flex-col">
        {!convId ? <Empty>Tạo hoặc chọn một hội thoại ở cột trái.</Empty> : (
          <>
            <CardHeader>
              <CardTitle>{conv.data?.title ?? '...'}</CardTitle>
              <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)} aria-label="Xóa hội thoại"><Trash2 className="h-4 w-4" /></Button>
            </CardHeader>
            {conv.isLoading && <Loading />}
            {conv.error && <ErrorBox error={conv.error} className="m-3" />}
            {conv.data && <Chat conv={conv.data} attach={attach} />}
          </>
        )}
      </Card>

      {/* Cột phải: kết quả phân tích + đề xuất */}
      <div className="space-y-4">
        {conv.data && <AnalysisCard messages={conv.data.messages} />}
        {conv.data && <SuggestionsCard projectId={projectId} convId={convId} suggestions={conv.data.suggestions} />}
      </div>

      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Xóa hội thoại">
        <p className="text-sm">Ẩn hội thoại “{conv.data?.title}”? Nội dung vẫn được lưu trong nhật ký (không xóa vĩnh viễn).</p>
        {del.error && <ErrorBox error={del.error} className="mt-2" />}
        <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setConfirmDelete(false)}>Hủy</Button><Button variant="destructive" onClick={() => del.mutate()} disabled={del.isPending}>Xóa</Button></div>
      </Dialog>
    </div>
  );
}

function Chat({ conv, attach }: { conv: AiConversationDetail; attach: Record<string, Attach> }) {
  const qc = useQueryClient();
  const [task, setTask] = useState<AiTask>('CHAT');
  const [content, setContent] = useState('');
  const [confidential, setConfidential] = useState<{ message: string } | null>(null);
  const [last, setLast] = useState<AiSendResponse | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [conv.messages.length]);
  const send = useMutation({
    mutationFn: (confirm: boolean) => api<AiSendResponse>(`/ai/conversations/${conv.id}/messages`, {
      method: 'POST',
      json: {
        task, content, confirmConfidential: confirm,
        attachments: Object.entries(attach).map(([documentId, a]) => ({ documentId, mode: a.mode, ...(parsePages(a.pages).length ? { pages: parsePages(a.pages) } : {}) })),
      },
    }),
    onSuccess: (r) => { setLast(r); setContent(''); setConfidential(null); qc.invalidateQueries({ queryKey: ['ai-conv', conv.id] }); qc.invalidateQueries({ queryKey: ['ai-convs', conv.projectId] }); },
    onError: (e) => { if (e instanceof ApiError && e.body?.code === 'CONFIDENTIAL_CONFIRM_REQUIRED') setConfidential({ message: e.message }); },
  });
  const showError = send.error && !(send.error instanceof ApiError && send.error.body?.code === 'CONFIDENTIAL_CONFIRM_REQUIRED');
  const nAttach = Object.keys(attach).length;
  return (
    <>
      <div className="flex-1 space-y-3 overflow-y-auto p-4" style={{ maxHeight: 620 }} data-testid="ai-messages">
        {conv.messages.length === 0 && <p className="text-center text-sm text-slate-400">Chưa có tin nhắn. Chọn loại yêu cầu, nhập nội dung và bấm Gửi.</p>}
        {conv.messages.map((m) => <MessageBubble key={m.id} m={m} />)}
        <div ref={bottom} />
      </div>
      <div className="space-y-2 border-t border-slate-100 p-3">
        {last?.warnings.map((w) => <p key={w} className="text-xs text-amber-700">⚠ {w}</p>)}
        {last && last.attempts.length > 1 && <p className="text-xs text-slate-500">Đã thử: {last.attempts.map((a) => `${a.model} ${a.ok ? '✓' : `✗ ${a.errorCode}`}`).join(' → ')}</p>}
        {showError && <ErrorBox error={send.error} />}
        <div className="flex gap-2">
          <Select className="w-56" value={task} onChange={(e) => setTask(e.target.value as AiTask)} aria-label="Loại yêu cầu">
            {(Object.keys(TASKS) as AiTask[]).map((t) => <option key={t} value={t}>{TASKS[t]}</option>)}
          </Select>
          {nAttach > 0 && <Badge tone="blue" className="self-center">{nAttach} tài liệu gửi kèm</Badge>}
        </div>
        <div className="flex gap-2">
          <Textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder={task === 'CHAT' ? 'Hỏi về dự án...' : task === 'ANALYZE' ? 'VD: Phân tích yêu cầu khách hàng trong hồ sơ' : 'VD: Đề xuất hạng mục mạng LAN và tủ rack'} aria-label="Nội dung gửi AI"
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && content.trim()) send.mutate(false); }} />
          <Button onClick={() => send.mutate(false)} disabled={!content.trim() || send.isPending} className="self-end"><Send className="h-4 w-4" />{send.isPending ? 'Đang gửi...' : 'Gửi'}</Button>
        </div>
      </div>
      <Dialog open={!!confidential} onClose={() => setConfidential(null)} title="Gửi tài liệu mật ra AI bên ngoài?">
        <div className="flex gap-2 text-sm"><ShieldAlert className="h-5 w-5 shrink-0 text-red-600" /><p>{confidential?.message}</p></div>
        <p className="mt-2 text-xs text-slate-500">Nội dung tài liệu sẽ rời khỏi máy chủ công ty. Việc gửi được ghi vào nhật ký.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfidential(null)}>Không gửi</Button>
          <Button variant="destructive" onClick={() => send.mutate(true)} disabled={send.isPending}>Tôi xác nhận gửi</Button>
        </div>
      </Dialog>
    </>
  );
}

function MessageBubble({ m }: { m: AiMessage }) {
  const user = m.role === 'USER';
  return (
    <div className={`flex gap-2 ${user ? 'flex-row-reverse' : ''}`} data-testid={`msg-${m.role}`}>
      <div className={`mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${user ? 'bg-navy text-white' : 'bg-accent-50 text-accent-700'}`}>{user ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}</div>
      <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${user ? 'bg-navy-50' : m.status === 'OK' ? 'bg-slate-50' : 'border border-red-200 bg-red-50'}`}>
        <div className="mb-1 flex flex-wrap items-center gap-1 text-xs text-slate-500">
          {m.task !== 'CHAT' && <Badge tone="navy">{TASKS[m.task]}</Badge>}
          {!user && m.modelId && <span>{m.providerCode} · {m.modelId}</span>}
          <span>{formatDateTime(m.createdAt)}</span>
          {!user && <Badge tone="amber">Bản nháp AI</Badge>}
        </div>
        <div className="whitespace-pre-wrap break-words">{m.content}</div>
        {m.errorMessage && <p className="mt-1 text-xs text-red-700">{m.errorMessage}</p>}
        {m.attachments?.length > 0 && (
          <ul className="mt-1 space-y-0.5 text-xs text-slate-500">
            {m.attachments.map((a) => (
              <li key={a.documentId}>📎 {a.fileName} (v{a.versionNo}) · {a.mode === 'IMAGE' ? 'ảnh' : 'chữ'}{a.pages.length ? ` · trang ${a.pages.join(', ')}` : ''}{a.notes.map((n) => <span key={n} className="block text-amber-700">{n}</span>)}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function AnalysisCard({ messages }: { messages: AiMessage[] }) {
  const latest = [...messages].reverse().find((m) => m.role === 'ASSISTANT' && m.task === 'ANALYZE' && m.status === 'OK' && m.result);
  return (
    <Card>
      <CardHeader><CardTitle>Kết quả phân tích</CardTitle>{latest && <span className="text-xs text-slate-400">{formatDateTime(latest.createdAt)}</span>}</CardHeader>
      <CardContent className="max-h-[480px] space-y-3 overflow-y-auto p-3" data-testid="ai-analysis">
        {!latest ? <p className="text-xs text-slate-500">Chọn “Phân tích yêu cầu dự án” rồi gửi để có kết quả theo từng mục.</p> : SECTIONS.map(([k, label]) => {
          const pts = (latest.result?.[k] as AiPoint[] | undefined) ?? [];
          if (!pts.length) return null;
          return (
            <div key={k}>
              <p className="text-xs font-semibold text-navy">{label}</p>
              <ul className="mt-1 space-y-1">{pts.map((p, i) => <li key={i} className="flex items-start justify-between gap-1 text-sm"><span>• {p.text}</span><OriginBadge o={p.origin} source={p.source} /></li>)}</ul>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function SuggestionsCard({ projectId, convId, suggestions }: { projectId: string; convId: string; suggestions: AiSuggestion[] }) {
  const [accepting, setAccepting] = useState<AiSuggestion | null>(null);
  const [rejecting, setRejecting] = useState<AiSuggestion | null>(null);
  const pending = suggestions.filter((s) => s.status === 'PENDING');
  const done = suggestions.filter((s) => s.status !== 'PENDING');
  return (
    <Card>
      <CardHeader><CardTitle>Đề xuất BOQ chờ duyệt ({pending.length})</CardTitle><Link href={`/projects/${projectId}/boq`} className="text-xs text-accent hover:underline">Mở BOQ</Link></CardHeader>
      <CardContent className="max-h-[520px] space-y-2 overflow-y-auto p-3" data-testid="ai-suggestions">
        {suggestions.length === 0 && <p className="text-xs text-slate-500">Chọn “Đề xuất hạng mục BOQ” rồi gửi. Đề xuất không có giá; chỉ thành dòng BOQ khi bạn duyệt.</p>}
        {pending.map((s) => <SuggestionRow key={s.id} s={s} onAccept={() => setAccepting(s)} onReject={() => setRejecting(s)} />)}
        {done.length > 0 && <p className="pt-2 text-xs font-medium text-slate-500">Đã xử lý</p>}
        {done.map((s) => <SuggestionRow key={s.id} s={s} />)}
      </CardContent>
      {accepting && <AcceptDialog projectId={projectId} convId={convId} s={accepting} onClose={() => setAccepting(null)} />}
      {rejecting && <RejectDialog convId={convId} s={rejecting} onClose={() => setRejecting(null)} />}
    </Card>
  );
}

function SuggestionRow({ s, onAccept, onReject }: { s: AiSuggestion; onAccept?: () => void; onReject?: () => void }) {
  const p = s.payload;
  return (
    <div className={`rounded border p-2 text-sm ${s.status === 'PENDING' ? 'border-slate-200' : 'border-slate-100 opacity-70'}`}>
      <div className="flex items-start justify-between gap-1">
        <span className="font-medium">{p.name}</span><OriginBadge o={p.origin} source={p.source} />
      </div>
      <div className="text-xs text-slate-500">
        {ITEM_TYPES[p.itemType]}{p.discipline ? ` · ${p.discipline}` : ''}{p.category ? ` · ${p.category}` : ''} · ĐVT: {p.unit ?? '—'} · KL: {p.quantity ?? <span className="text-amber-700">chưa có</span>}
        {p.quantityBasis && <span className="block">Cơ sở KL: {p.quantityBasis}</span>}
        {p.quantityDropped && <span className="block text-amber-700">AI ghi khối lượng nhưng không nêu cơ sở – đã bỏ</span>}
        {p.description && <span className="block">{p.description}</span>}
      </div>
      {s.status === 'PENDING' ? (
        <div className="mt-1 flex gap-1"><Button size="sm" onClick={onAccept}>Duyệt → BOQ</Button><Button size="sm" variant="outline" onClick={onReject}>Bỏ</Button></div>
      ) : s.status === 'ACCEPTED' ? <Badge tone="green" className="mt-1">Đã thêm vào BOQ</Badge> : <Badge className="mt-1">Đã bỏ{s.decisionNote ? `: ${s.decisionNote}` : ''}</Badge>}
    </div>
  );
}

function AcceptDialog({ projectId, convId, s, onClose }: { projectId: string; convId: string; s: AiSuggestion; onClose: () => void }) {
  const qc = useQueryClient();
  const p: AiBoqPayload = s.payload;
  const sheet = useQuery({ queryKey: ['boq', projectId], queryFn: () => api<BoqSheet>(`/projects/${projectId}/boq`), retry: false });
  const cats = sheet.data?.categories ?? [];
  const guess = cats.find((c) => p.category && c.name.toLowerCase() === p.category.toLowerCase()) ?? cats.find((c) => p.discipline && c.discipline.code === p.discipline);
  const [f, setF] = useState({ categoryId: '', itemType: p.itemType, name: p.name, description: p.description ?? '', unitName: p.unit ?? '', quantity: p.quantity ?? '', quantityBasis: p.quantityBasis ?? '' });
  useEffect(() => { if (!f.categoryId && guess) setF((x) => ({ ...x, categoryId: guess.id })); }, [guess, f.categoryId]);
  const save = useMutation({
    mutationFn: () => api(`/ai/suggestions/${s.id}/accept`, { method: 'POST', json: f }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['ai-conv', convId] }); qc.invalidateQueries({ queryKey: ['boq', projectId] }); onClose(); },
  });
  return (
    <Dialog open onClose={onClose} title="Duyệt đề xuất → dòng BOQ (Nháp)">
      {sheet.error && <ErrorBox error={new Error('Dự án chưa có BOQ – mở “Bóc tách BOQ” để tạo BOQ và nhóm hạng mục trước.')} />}
      {sheet.data && cats.length === 0 && <ErrorBox error={new Error('BOQ chưa có nhóm hạng mục – tạo nhóm trong trang BOQ trước.')} />}
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Nhóm BOQ"><Select value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })} aria-label="Nhóm BOQ">
            <option value="">— Chọn —</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.discipline.code} · {c.name}</option>)}
          </Select></Field>
          <Field label="Loại"><Select value={f.itemType} onChange={(e) => setF({ ...f, itemType: e.target.value as BoqItemType })}>
            {(Object.keys(ITEM_TYPES) as BoqItemType[]).map((t) => <option key={t} value={t}>{ITEM_TYPES[t]}</option>)}
          </Select></Field>
        </div>
        <Field label="Tên hạng mục"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Mô tả / thông số"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Đơn vị"><Input value={f.unitName} onChange={(e) => setF({ ...f, unitName: e.target.value })} /></Field>
          <Field label="Khối lượng" className="col-span-2" hint="Để trống nếu chưa bóc tách/khảo sát."><Input inputMode="decimal" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} aria-label="Khối lượng" /></Field>
        </div>
        {f.quantity && <Field label="Cơ sở khối lượng (bắt buộc)"><Input value={f.quantityBasis} onChange={(e) => setF({ ...f, quantityBasis: e.target.value })} placeholder="VD: Đếm trên bản vẽ MB-01 trang 2" aria-label="Cơ sở khối lượng" /></Field>}
        <p className="text-xs text-slate-500">Dòng BOQ được tạo ở trạng thái Nháp, <b>chưa có giá vốn</b> – nhập giá từ thư viện/báo giá NCC sau. Nguồn “AI đề xuất – người dùng duyệt” được ghi lại.</p>
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => save.mutate()} disabled={save.isPending || !f.categoryId}>Thêm vào BOQ</Button></div>
      </div>
    </Dialog>
  );
}

function RejectDialog({ convId, s, onClose }: { convId: string; s: AiSuggestion; onClose: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const save = useMutation({ mutationFn: () => api(`/ai/suggestions/${s.id}/reject`, { method: 'POST', json: { note } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['ai-conv', convId] }); onClose(); } });
  return (
    <Dialog open onClose={onClose} title={`Bỏ đề xuất “${s.payload.name}”`}>
      <Field label="Lý do (không bắt buộc)"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {save.error && <ErrorBox error={save.error} className="mt-2" />}
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => save.mutate()} disabled={save.isPending}>Bỏ đề xuất</Button></div>
    </Dialog>
  );
}
