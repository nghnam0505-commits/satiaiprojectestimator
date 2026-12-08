'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Calculator, ClipboardList, Layers, Pencil, ScanSearch, Trash2 } from 'lucide-react';
import { PROJECT_STATUS_LABELS, PROJECT_STATUS_TRANSITIONS, type ProjectStatus } from '@sati/shared-types';
import { api } from '@/lib/api';
import type { AuditEntry, Project } from '@/lib/types';
import { formatDate, formatDateTime, formatNumber, formatVnd } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/input';
import { Dialog } from '@/components/ui/dialog';
import { ErrorBox, Loading } from '@/components/ui/states';
import { StatusBadge } from '@/components/status-badge';
import { DocumentsPanel } from '@/components/documents-panel';
import { ImportsPanel } from '@/components/imports-panel';

const ACTION_LABEL: Record<string, string> = { CREATE: 'Tạo mới', UPDATE: 'Sửa thông tin', STATUS_CHANGE: 'Đổi trạng thái', SOFT_DELETE: 'Xóa' };

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-0.5 text-sm">{children ?? '—'}</div>
    </div>
  );
}

export default function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const { data: p, isLoading, error } = useQuery({ queryKey: ['project', id], queryFn: () => api<Project>(`/projects/${id}`) });
  const audit = useQuery({ queryKey: ['project-history', id], queryFn: () => api<AuditEntry[]>(`/projects/${id}/history`) });
  const [statusOpen, setStatusOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<ProjectStatus | ''>('');
  const [statusNote, setStatusNote] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmCode, setConfirmCode] = useState('');

  const changeStatus = useMutation({
    mutationFn: () => api(`/projects/${id}/status`, { method: 'POST', json: { status: nextStatus, note: statusNote } }),
    onSuccess: () => {
      setStatusOpen(false);
      setStatusNote('');
      setNextStatus('');
      qc.invalidateQueries({ queryKey: ['project', id] });
      qc.invalidateQueries({ queryKey: ['project-history', id] });
      qc.invalidateQueries({ queryKey: ['projects'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
  const remove = useMutation({
    mutationFn: () => api(`/projects/${id}?confirmCode=${encodeURIComponent(confirmCode)}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['projects'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      router.push('/projects');
    },
  });

  if (isLoading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  if (!p) return null;
  const allowed = PROJECT_STATUS_TRANSITIONS[p.status];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/projects" className="text-xs text-accent hover:underline">← Danh sách dự án</Link>
          <h1 className="mt-1 text-xl font-semibold text-navy">{p.name}</h1>
          <div className="mt-1 flex items-center gap-2 text-sm text-slate-500">
            <span className="font-mono">{p.code}</span>
            <StatusBadge status={p.status} />
          </div>
        </div>
        <div className="flex gap-2">
          <Link href={`/projects/${p.id}/design`}><Button variant="outline"><Layers className="h-4 w-4" /> Phương án thiết kế</Button></Link>
          <Link href={`/projects/${p.id}/drawings`}><Button variant="outline"><ScanSearch className="h-4 w-4" /> Bản vẽ CAD</Button></Link>
          <Link href={`/projects/${p.id}/boq`}><Button variant="accent"><ClipboardList className="h-4 w-4" /> Bóc tách BOQ</Button></Link>
          <Link href={`/projects/${p.id}/estimate`}><Button variant="accent"><Calculator className="h-4 w-4" /> Dự toán</Button></Link>
          <Link href={`/ai-assistant?projectId=${p.id}`}><Button variant="outline"><Bot className="h-4 w-4" /> Trợ lý AI</Button></Link>
          <Button variant="outline" onClick={() => setStatusOpen(true)}>Đổi trạng thái</Button>
          {p.status !== 'ARCHIVED' && <Link href={`/projects/${p.id}/edit`}><Button variant="outline"><Pencil className="h-4 w-4" /> Sửa</Button></Link>}
          <Button variant="ghost" onClick={() => setDeleteOpen(true)} title="Xóa dự án"><Trash2 className="h-4 w-4 text-red-600" /></Button>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle>Thông tin dự án</CardTitle></CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-4">
          <Info label="Khách hàng">{p.customer ? <Link className="text-accent hover:underline" href={`/customers/${p.customer.id}`}>{p.customer.name}</Link> : null}</Info>
          <Info label="Người liên hệ">{p.contact ? `${p.contact.fullName}${p.contact.phone ? ` · ${p.contact.phone}` : ''}` : null}</Info>
          <Info label="Loại công trình">{p.projectType}</Info>
          <Info label="Nhóm dự án">{p.projectGroup}</Info>
          <Info label="Địa điểm">{p.location}</Info>
          <Info label="Địa chỉ công trình">{p.siteAddress}</Info>
          <Info label="Người phụ trách">{p.managerName}</Info>
          <Info label="Ngân sách dự kiến"><span className="num">{formatVnd(p.budgetVnd)}</span></Info>
          <Info label="Diện tích">{p.areaM2 ? `${formatNumber(p.areaM2)} m²` : null}</Info>
          <Info label="Số tầng">{p.floors}</Info>
          <Info label="Số lượng nhân sự">{p.headcount}</Info>
          <Info label="Thời gian triển khai">{p.durationDays ? `${p.durationDays} ngày` : null}</Info>
          <Info label="Ngày bắt đầu">{formatDate(p.startDate)}</Info>
          <Info label="Ngày kết thúc dự kiến">{formatDate(p.expectedEndDate)}</Info>
          <Info label="Tạo lúc">{formatDateTime(p.createdAt)}</Info>
          <Info label="Cập nhật">{formatDateTime(p.updatedAt)}</Info>
          <div className="md:col-span-4"><Info label="Phạm vi công việc"><p className="whitespace-pre-wrap">{p.scopeOfWork ?? '—'}</p></Info></div>
          {p.note && <div className="md:col-span-4"><Info label="Ghi chú"><p className="whitespace-pre-wrap">{p.note}</p></Info></div>}
        </CardContent>
      </Card>

      <DocumentsPanel projectId={p.id} />
      <ImportsPanel projectId={p.id} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Lịch sử trạng thái</CardTitle></CardHeader>
          <CardContent>
            <ol className="space-y-2 text-sm">
              {p.statusHistory?.map((h) => (
                <li key={h.id} className="flex gap-3">
                  <span className="w-36 shrink-0 text-xs text-slate-500">{formatDateTime(h.changedAt)}</span>
                  <span>
                    {h.fromStatus ? `${PROJECT_STATUS_LABELS[h.fromStatus]} → ` : ''}<b>{PROJECT_STATUS_LABELS[h.toStatus]}</b>
                    {h.note && <span className="text-slate-500"> – {h.note}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Nhật ký thay đổi</CardTitle></CardHeader>
          <CardContent>
            {audit.isLoading && <Loading />}
            <ol className="max-h-64 space-y-1.5 overflow-y-auto text-sm">
              {audit.data?.map((a) => (
                <li key={a.id} className="flex gap-3">
                  <span className="w-36 shrink-0 text-xs text-slate-500">{formatDateTime(a.createdAt)}</span>
                  <span>{ACTION_LABEL[a.action] ?? a.action}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>

      <Dialog open={statusOpen} onClose={() => setStatusOpen(false)} title="Đổi trạng thái dự án">
        <div className="space-y-3">
          <p className="text-sm">Trạng thái hiện tại: <StatusBadge status={p.status} /></p>
          <Field label="Chuyển sang">
            <Select value={nextStatus} onChange={(e) => setNextStatus(e.target.value as ProjectStatus)}>
              <option value="">— Chọn trạng thái —</option>
              {allowed.map((s) => <option key={s} value={s}>{PROJECT_STATUS_LABELS[s]}</option>)}
            </Select>
          </Field>
          <Field label="Ghi chú (tùy chọn)"><Input value={statusNote} onChange={(e) => setStatusNote(e.target.value)} /></Field>
          {changeStatus.error && <ErrorBox error={changeStatus.error} />}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStatusOpen(false)}>Hủy</Button>
            <Button variant="accent" disabled={!nextStatus || changeStatus.isPending} onClick={() => changeStatus.mutate()}>Xác nhận</Button>
          </div>
        </div>
      </Dialog>

      <Dialog open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Xác nhận xóa dự án">
        <div className="space-y-3 text-sm">
          <p>Dự án sẽ bị ẩn khỏi hệ thống (xóa mềm). Tài liệu và lịch sử vẫn được giữ trong cơ sở dữ liệu.</p>
          <Field label={`Nhập mã dự án "${p.code}" để xác nhận`}><Input value={confirmCode} onChange={(e) => setConfirmCode(e.target.value)} /></Field>
          {remove.error && <ErrorBox error={remove.error} />}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Hủy</Button>
            <Button variant="destructive" disabled={confirmCode !== p.code || remove.isPending} onClick={() => remove.mutate()}>Xóa dự án</Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
