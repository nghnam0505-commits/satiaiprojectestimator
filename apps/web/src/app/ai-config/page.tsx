'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Globe, KeyRound, Laptop, Plug, Plus, ShieldAlert, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { AiModel, AiProvider, AiProvidersResponse, AiRouting, AiUsageResponse } from '@/lib/types';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { Table, Td, Th } from '@/components/ui/table';

const TASK_LABEL: Record<string, string> = { CHAT: 'Hỏi đáp', ANALYZE: 'Phân tích', BOQ_SUGGEST: 'Đề xuất BOQ' };
const num = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toLocaleString('vi-VN'));

export default function AiConfigPage() {
  const q = useQuery({ queryKey: ['ai-providers'], queryFn: () => api<AiProvidersResponse>('/ai/providers') });
  return (
    <div className="space-y-4">
      <PageHeader title="Cấu hình AI" description="Nhà cung cấp AI, API Key (mã hóa ở máy chủ, không hiển thị lại), model, định tuyến và nhật ký sử dụng. AI chỉ được gọi khi người dùng bấm gửi." />
      {q.isLoading && <Loading />}
      {q.error && <ErrorBox error={q.error} />}
      {q.data && !q.data.encryptionConfigured && (
        <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" role="alert">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p>Máy chủ chưa cấu hình <code>APP_ENCRYPTION_KEY</code> nên chưa lưu được API Key. Xem hướng dẫn trong <code>docs/AI_PROVIDER_GUIDE.md</code>. Ollama (chạy trên máy, không cần key) vẫn dùng được.</p>
        </div>
      )}
      {q.data && (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            {q.data.providers.map((p) => <ProviderCard key={p.code} p={p} />)}
          </div>
          <RoutingCard data={q.data} />
          <UsageCard />
        </>
      )}
    </div>
  );
}

function ProviderCard({ p }: { p: AiProvider }) {
  const qc = useQueryClient();
  const set = (d: AiProvidersResponse) => qc.setQueryData(['ai-providers'], d);
  const [f, setF] = useState({ enabled: p.enabled, baseUrl: p.baseUrl, monthlyTokenLimit: p.monthlyTokenLimit ?? '', blockOverLimit: p.blockOverLimit });
  const [key, setKey] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [editModel, setEditModel] = useState<AiModel | 'new' | null>(null);
  // Chỉ nạp lại biểu mẫu khi cấu hình provider thay đổi (lưu key không xóa phần đang sửa dở)
  useEffect(
    () => {
      setF({ enabled: p.enabled, baseUrl: p.baseUrl, monthlyTokenLimit: p.monthlyTokenLimit ?? '', blockOverLimit: p.blockOverLimit });
    },
    [p.enabled, p.baseUrl, p.monthlyTokenLimit, p.blockOverLimit],
  );
  const save = useMutation({ mutationFn: () => api<AiProvidersResponse>(`/ai/providers/${p.code}`, { method: 'PUT', json: f }), onSuccess: set });
  const saveKey = useMutation({ mutationFn: () => api<AiProvidersResponse>(`/ai/providers/${p.code}/key`, { method: 'PUT', json: { apiKey: key } }), onSuccess: (d) => { set(d); setKey(''); } });
  const removeKey = useMutation({ mutationFn: () => api<AiProvidersResponse>(`/ai/providers/${p.code}/key`, { method: 'DELETE' }), onSuccess: (d) => { set(d); setConfirmRemove(false); } });
  const test = useMutation({
    mutationFn: () => api<{ ok: boolean; message: string; models: number }>(`/ai/providers/${p.code}/test`, { method: 'POST' }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['ai-providers'] }),
  });
  const limitPct = p.monthlyTokenLimit ? Math.min(100, Math.round((p.usedTokensThisMonth / Number(p.monthlyTokenLimit)) * 100)) : null;
  return (
    <Card data-testid={`provider-${p.code}`}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {p.name}
          {p.external ? <Badge tone="amber"><Globe className="mr-1 h-3 w-3" />Gửi dữ liệu ra ngoài</Badge> : <Badge tone="green"><Laptop className="mr-1 h-3 w-3" />Chạy trên máy</Badge>}
        </CardTitle>
        {p.enabled ? <Badge tone="green">Đang bật</Badge> : <Badge>Đang tắt</Badge>}
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Địa chỉ API (base URL)" className="sm:col-span-2"><Input value={f.baseUrl} onChange={(e) => setF({ ...f, baseUrl: e.target.value })} aria-label={`Địa chỉ API ${p.name}`} /></Field>
          <Field label="Hạn mức token/tháng (tự đặt)" hint="Để trống = không giới hạn. Không giả định quota miễn phí của nhà cung cấp.">
            <Input inputMode="numeric" value={f.monthlyTokenLimit} onChange={(e) => setF({ ...f, monthlyTokenLimit: e.target.value.replace(/\D/g, '') })} />
          </Field>
          <div className="space-y-2 pt-5 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.blockOverLimit} onChange={(e) => setF({ ...f, blockOverLimit: e.target.checked })} /> Chặn gọi khi vượt hạn mức</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} aria-label={`Bật ${p.name}`} /> Bật provider</label>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>Lưu cấu hình</Button>
          <Button size="sm" variant="outline" onClick={() => test.mutate()} disabled={test.isPending || (p.needsKey && !p.hasApiKey)}><Plug className="h-3.5 w-3.5" />{test.isPending ? 'Đang kiểm tra...' : 'Kiểm tra kết nối'}</Button>
          <span className="text-xs text-slate-500">Đã dùng tháng này: <b>{num(p.usedTokensThisMonth)}</b> token{limitPct !== null && ` (${limitPct}%)`}</span>
          {p.overLimit && <Badge tone="red">Vượt hạn mức</Badge>}
        </div>
        {save.error && <ErrorBox error={save.error} />}
        {test.error && <ErrorBox error={test.error} />}
        {(test.data || p.lastTestAt) && (
          <p className={`flex items-start gap-1.5 text-xs ${(test.data?.ok ?? p.lastTestOk) ? 'text-emerald-700' : 'text-red-700'}`} data-testid={`test-result-${p.code}`}>
            {(test.data?.ok ?? p.lastTestOk) ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <XCircle className="h-3.5 w-3.5 shrink-0" />}
            {test.data?.message ?? p.lastTestMessage} {p.lastTestAt && <span className="text-slate-400">({formatDateTime(p.lastTestAt)})</span>}
          </p>
        )}
        {p.needsKey && (
          <div className="rounded-md border border-slate-200 p-3">
            <div className="mb-2 flex items-start gap-2 text-xs text-slate-600">
              <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{p.hasApiKey ? <>Đã lưu API Key (kết thúc bằng <b>…{p.apiKeyLast4}</b>, cập nhật {p.apiKeyUpdatedAt ? formatDateTime(p.apiKeyUpdatedAt) : ''}). Key không bao giờ hiển thị lại.</> : 'Chưa có API Key.'}</span>
            </div>
            <div className="flex gap-2">
              <Input type="password" autoComplete="off" placeholder={p.hasApiKey ? 'Nhập key mới để thay' : 'Dán API Key'} value={key} onChange={(e) => setKey(e.target.value)} aria-label={`API Key ${p.name}`} />
              <Button size="sm" onClick={() => saveKey.mutate()} disabled={!key || saveKey.isPending}>Lưu key</Button>
              {p.hasApiKey && <Button size="sm" variant="outline" onClick={() => setConfirmRemove(true)}>Xóa key</Button>}
            </div>
            {saveKey.error && <ErrorBox error={saveKey.error} className="mt-2" />}
          </div>
        )}
        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">Model ({p.models.length})</span>
            <Button size="sm" variant="ghost" onClick={() => setEditModel('new')}><Plus className="h-3.5 w-3.5" />Thêm model</Button>
          </div>
          {p.models.length === 0 ? <p className="text-xs text-slate-500">Bấm “Kiểm tra kết nối” để lấy danh sách model, hoặc thêm tay.</p> : (
            <div className="max-h-56 overflow-y-auto rounded border border-slate-100">
              <Table>
                <thead><tr><Th>Model</Th><Th>Năng lực</Th><Th>Giá tham khảo (USD/1M)</Th><Th /></tr></thead>
                <tbody>
                  {p.models.map((m) => (
                    <tr key={m.id} className={m.isActive ? '' : 'opacity-50'}>
                      <Td className="font-mono text-xs">{m.modelId}</Td>
                      <Td className="space-x-1 text-xs">
                        {m.supportsVision && <Badge tone="blue">Ảnh</Badge>}
                        {m.supportsJson && <Badge tone="navy">JSON</Badge>}
                        {m.supportsReasoning && <Badge>Suy luận</Badge>}
                        {!m.capabilityVerified && <Badge tone="amber">Chưa xác minh</Badge>}
                      </Td>
                      <Td className="text-xs">{m.priceInPerMTok ? `${m.priceInPerMTok} / ${m.priceOutPerMTok}` : '—'}</Td>
                      <Td><Button size="sm" variant="ghost" onClick={() => setEditModel(m)} aria-label={`Sửa ${m.modelId}`}>Sửa</Button></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
        </div>
      </CardContent>
      <Dialog open={confirmRemove} onClose={() => setConfirmRemove(false)} title="Xóa API Key">
        <p className="text-sm">Xóa API Key của {p.name}? Provider sẽ bị tắt cho tới khi nhập key mới.</p>
        {removeKey.error && <ErrorBox error={removeKey.error} className="mt-2" />}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmRemove(false)}>Hủy</Button>
          <Button variant="destructive" onClick={() => removeKey.mutate()} disabled={removeKey.isPending}>Xóa key</Button>
        </div>
      </Dialog>
      {editModel && <ModelDialog provider={p} model={editModel === 'new' ? null : editModel} onClose={() => setEditModel(null)} />}
    </Card>
  );
}

function ModelDialog({ provider, model, onClose }: { provider: AiProvider; model: AiModel | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    modelId: model?.modelId ?? '', displayName: model?.displayName ?? '', supportsVision: model?.supportsVision ?? false, supportsJson: model?.supportsJson ?? false,
    supportsReasoning: model?.supportsReasoning ?? false, contextWindow: model?.contextWindow?.toString() ?? '', priceInPerMTok: model?.priceInPerMTok ?? '',
    priceOutPerMTok: model?.priceOutPerMTok ?? '', capabilityVerified: model?.capabilityVerified ?? false, isActive: model?.isActive ?? true,
  });
  const save = useMutation({
    mutationFn: () => (model ? api(`/ai/models/${model.id}`, { method: 'PUT', json: f }) : api(`/ai/providers/${provider.code}/models`, { method: 'POST', json: f })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['ai-providers'] }); onClose(); },
  });
  const check = (k: 'supportsVision' | 'supportsJson' | 'supportsReasoning' | 'capabilityVerified' | 'isActive', label: string) => (
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} /> {label}</label>
  );
  return (
    <Dialog open onClose={onClose} title={model ? `Model ${model.modelId}` : `Thêm model – ${provider.name}`}>
      <div className="space-y-3">
        <Field label="Mã model"><Input value={f.modelId} disabled={!!model} onChange={(e) => setF({ ...f, modelId: e.target.value })} /></Field>
        <Field label="Tên hiển thị"><Input value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></Field>
        <p className="text-xs text-slate-500">Năng lực model do người dùng xác nhận theo tài liệu nhà cung cấp – hệ thống không tự giả định model nào đọc được ảnh.</p>
        <div className="grid grid-cols-2 gap-2">
          {check('supportsVision', 'Đọc ảnh (vision)')}{check('supportsJson', 'Trả JSON')}{check('supportsReasoning', 'Suy luận')}{check('capabilityVerified', 'Đã xác minh năng lực')}{check('isActive', 'Đang dùng')}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Context (token)"><Input inputMode="numeric" value={f.contextWindow} onChange={(e) => setF({ ...f, contextWindow: e.target.value.replace(/\D/g, '') })} /></Field>
          <Field label="Giá vào USD/1M"><Input value={f.priceInPerMTok} onChange={(e) => setF({ ...f, priceInPerMTok: e.target.value })} /></Field>
          <Field label="Giá ra USD/1M"><Input value={f.priceOutPerMTok} onChange={(e) => setF({ ...f, priceOutPerMTok: e.target.value })} /></Field>
        </div>
        <p className="text-xs text-slate-500">Giá tham khảo chỉ để ước tính chi phí gọi AI; để trống nếu chưa có nguồn giá.</p>
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => save.mutate()} disabled={save.isPending}>Lưu</Button></div>
      </div>
    </Dialog>
  );
}

function RoutingCard({ data }: { data: AiProvidersResponse }) {
  const qc = useQueryClient();
  const [r, setR] = useState<AiRouting>(data.routing);
  useEffect(() => {
    setR(data.routing);
  }, [data.routing]);
  const options = data.providers.flatMap((p) => p.models.filter((m) => m.isActive).map((m) => ({ id: m.id, label: `${p.name} · ${m.modelId}${p.enabled ? '' : ' (provider tắt)'}`, vision: m.supportsVision })));
  const save = useMutation({ mutationFn: () => api<AiProvidersResponse>('/ai/routing', { method: 'PUT', json: r }), onSuccess: (d) => qc.setQueryData(['ai-providers'], d) });
  const fallbacks = [...r.fallbackModelIds, ''].slice(0, 5);
  return (
    <Card>
      <CardHeader><CardTitle>Định tuyến model</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {options.length === 0 ? <Empty>Chưa có model nào. Bật provider và bấm “Kiểm tra kết nối” để lấy danh sách model.</Empty> : (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Model mặc định"><Select value={r.primaryModelId ?? ''} onChange={(e) => setR({ ...r, primaryModelId: e.target.value || null })} aria-label="Model mặc định">
                <option value="">— Chưa chọn —</option>{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </Select></Field>
              <Field label="Model đọc ảnh (vision)" hint="Chỉ model đã đánh dấu “Đọc ảnh”. Dùng khi gửi ảnh trang PDF/ảnh chụp.">
                <Select value={r.visionModelId ?? ''} onChange={(e) => setR({ ...r, visionModelId: e.target.value || null })} aria-label="Model đọc ảnh">
                  <option value="">— Không dùng —</option>{options.filter((o) => o.vision).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Model dự phòng (thử lần lượt khi model mặc định lỗi / hết quota)">
              <div className="grid gap-2 md:grid-cols-2">
                {fallbacks.map((id, i) => (
                  <Select key={i} value={id} aria-label={`Model dự phòng ${i + 1}`} onChange={(e) => {
                    const list = [...r.fallbackModelIds];
                    if (e.target.value) list[i] = e.target.value; else list.splice(i, 1);
                    setR({ ...r, fallbackModelIds: list.filter(Boolean) });
                  }}>
                    <option value="">— Không —</option>{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </Select>
                ))}
              </div>
            </Field>
            {save.error && <ErrorBox error={save.error} />}
            <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>Lưu định tuyến</Button>
            {save.isSuccess && <span className="ml-2 text-xs text-emerald-700">Đã lưu</span>}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function UsageCard() {
  const [status, setStatus] = useState('');
  const q = useQuery({ queryKey: ['ai-usage', status], queryFn: () => api<AiUsageResponse>(`/ai/usage${status ? `?status=${status}` : ''}`) });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Nhật ký sử dụng AI</CardTitle>
        <Select className="w-40" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Lọc trạng thái"><option value="">Tất cả</option><option value="SUCCESS">Thành công</option><option value="ERROR">Lỗi</option></Select>
      </CardHeader>
      {q.isLoading && <Loading />}
      {q.error && <ErrorBox error={q.error} className="m-3" />}
      {q.data && (
        <CardContent className="space-y-4">
          <div>
            <p className="mb-1 text-xs font-medium text-slate-600">Tháng này (từ {formatDateTime(q.data.monthStart)})</p>
            {q.data.summary.length === 0 ? <p className="text-xs text-slate-500">Chưa có lần gọi nào.</p> : (
              <Table>
                <thead><tr><Th>Provider</Th><Th>Kết quả</Th><Th className="text-right">Số lần</Th><Th className="text-right">Token vào</Th><Th className="text-right">Token ra</Th><Th className="text-right">Chi phí ước tính (USD)</Th></tr></thead>
                <tbody>{q.data.summary.map((s) => (
                  <tr key={s.providerCode + s.status}><Td>{s.providerCode}</Td><Td>{s.status === 'SUCCESS' ? <Badge tone="green">Thành công</Badge> : <Badge tone="red">Lỗi</Badge>}</Td>
                    <Td className="num text-right">{num(s.calls)}</Td><Td className="num text-right">{num(s.inputTokens)}</Td><Td className="num text-right">{num(s.outputTokens)}</Td><Td className="num text-right">{s.estimatedCost ?? '—'}</Td></tr>
                ))}</tbody>
              </Table>
            )}
          </div>
          {q.data.logs.length > 0 && (
            <div className="max-h-96 overflow-y-auto">
              <Table>
                <thead><tr><Th>Thời gian</Th><Th>Provider / model</Th><Th>Việc</Th><Th>Kết quả</Th><Th className="text-right">Token</Th><Th className="text-right">ms</Th><Th className="text-right">USD</Th></tr></thead>
                <tbody>{q.data.logs.map((l) => (
                  <tr key={l.id}>
                    <Td className="text-xs">{formatDateTime(l.createdAt)}</Td>
                    <Td className="text-xs">{l.providerCode} · <span className="font-mono">{l.modelId}</span>{l.isFallback && <Badge tone="amber" className="ml-1">dự phòng</Badge>}</Td>
                    <Td className="text-xs">{TASK_LABEL[l.task] ?? l.task}</Td>
                    <Td className="text-xs">{l.status === 'SUCCESS' ? <Badge tone="green">OK</Badge> : <span className="text-red-700" title={l.errorMessage ?? ''}><Badge tone="red">{l.errorCode}</Badge> {l.errorMessage?.slice(0, 80)}</span>}</Td>
                    <Td className="num text-right text-xs">{num(l.totalTokens)}</Td>
                    <Td className="num text-right text-xs">{num(l.latencyMs)}</Td>
                    <Td className="num text-right text-xs">{l.estimatedCost ?? '—'}</Td>
                  </tr>
                ))}</tbody>
              </Table>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
