'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, DatabaseBackup, Download, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { api, API_URL } from '@/lib/api';
import { formatBytes, formatDateTime } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { Table, Td, Th } from '@/components/ui/table';

interface Backup {
  name: string; createdAt: string; trigger: 'MANUAL' | 'AUTO' | 'CLI' | 'PRE_RESTORE'; createdBy: string | null; appVersion: string;
  counts: Record<string, number>; files: { name: string; bytes: number; sha256: string }[]; storageFileCount: number; note: string | null; totalBytes: number;
}
interface Status { backupRoot: string; intervalHours: number; keep: number; running: boolean; lastAuto: { at: string; ok: boolean; message: string } | null; backups: Backup[] }
interface VerifyResult { name: string; ok: boolean; checks: { check: string; ok: boolean; detail: string }[] }

const TRIGGER: Record<Backup['trigger'], string> = { MANUAL: 'Thủ công', AUTO: 'Tự động', CLI: 'Dòng lệnh', PRE_RESTORE: 'Trước phục hồi' };

export default function BackupsPage() {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ['backups'], queryFn: () => api<Status>('/backups') });
  const [note, setNote] = useState('');
  const [verified, setVerified] = useState<VerifyResult | null>(null);
  const [deleting, setDeleting] = useState<Backup | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['backups'] });

  const create = useMutation({ mutationFn: () => api<Backup>('/backups', { method: 'POST', json: { note } }), onSuccess: () => { setNote(''); void refresh(); } });
  const verify = useMutation({ mutationFn: (name: string) => api<VerifyResult>(`/backups/${encodeURIComponent(name)}/verify`, { method: 'POST' }), onSuccess: setVerified });
  const remove = useMutation({
    mutationFn: (name: string) => api(`/backups/${encodeURIComponent(name)}?confirm=true`, { method: 'DELETE' }),
    onSuccess: () => { setDeleting(null); void refresh(); },
  });

  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="Sao lưu dữ liệu" description="Mỗi bản sao lưu gồm cơ sở dữ liệu (pg_dump) và toàn bộ file đã tải lên, kèm mã kiểm tra SHA-256." />

      <Card>
        <CardHeader><CardTitle>Tạo bản sao lưu</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Ghi chú (không bắt buộc)" className="min-w-[280px] flex-1">
              <Input name="note" value={note} maxLength={300} placeholder="VD: Trước khi nhập bảng giá mới" onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Button onClick={() => create.mutate()} disabled={create.isPending || status.data?.running}>
              <DatabaseBackup className="h-4 w-4" /> {create.isPending ? 'Đang sao lưu...' : 'Sao lưu ngay'}
            </Button>
          </div>
          {create.error && <ErrorBox error={create.error} />}
          {create.data && <p className="text-sm text-emerald-700" role="status">Đã tạo bản sao lưu {create.data.name}.</p>}
          {status.data && (
            <div className="text-xs text-slate-500">
              <div>Thư mục lưu trên máy chủ: <span className="font-mono">{status.data.backupRoot}</span></div>
              <div>
                Sao lưu tự động: {status.data.intervalHours > 0 ? `mỗi ${status.data.intervalHours} giờ, giữ ${status.data.keep} bản tự động gần nhất` : 'đang tắt (đặt BACKUP_INTERVAL_HOURS trong .env để bật)'}
                {status.data.lastAuto && <> · Lần gần nhất {formatDateTime(status.data.lastAuto.at)}: {status.data.lastAuto.ok ? 'thành công' : `lỗi – ${status.data.lastAuto.message}`}</>}
              </div>
              <div>Nên chép thư mục sao lưu sang ổ khác hoặc máy khác định kỳ; bản sao lưu nằm cùng máy chủ không bảo vệ được khi hỏng ổ cứng.</div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Các bản sao lưu</CardTitle></CardHeader>
        {status.isLoading && <Loading />}
        {status.error && <ErrorBox error={status.error} className="m-4" />}
        {status.data && status.data.backups.length === 0 && <Empty>Chưa có bản sao lưu nào.</Empty>}
        {status.data && status.data.backups.length > 0 && (
          <Table>
            <thead><tr><Th>Bản sao lưu</Th><Th>Thời gian</Th><Th>Loại</Th><Th>Dữ liệu</Th><Th className="text-right">Dung lượng</Th><Th>Tải về</Th><Th /></tr></thead>
            <tbody>
              {status.data.backups.map((b) => (
                <tr key={b.name} data-backup={b.name}>
                  <Td><div className="font-mono text-xs">{b.name}</div>{b.note && <div className="text-xs text-slate-500">{b.note}</div>}<div className="text-[11px] text-slate-400">{b.createdBy ?? '—'} · v{b.appVersion}</div></Td>
                  <Td className="whitespace-nowrap text-xs">{formatDateTime(b.createdAt)}</Td>
                  <Td><Badge tone={b.trigger === 'MANUAL' ? 'blue' : 'slate'}>{TRIGGER[b.trigger]}</Badge></Td>
                  <Td className="text-xs text-slate-600">{b.counts.projects ?? 0} dự án · {b.counts.boq_items ?? 0} dòng BOQ · {b.storageFileCount} file</Td>
                  <Td className="whitespace-nowrap text-right text-xs">{formatBytes(b.totalBytes)}</Td>
                  <Td className="whitespace-nowrap text-xs">
                    {b.files.map((f) => (
                      <a key={f.name} className="mr-2 inline-flex items-center gap-1 text-accent hover:underline" href={`${API_URL}/backups/${encodeURIComponent(b.name)}/files/${encodeURIComponent(f.name)}`} title={`SHA-256: ${f.sha256}`}>
                        <Download className="h-3 w-3" />{f.name}
                      </a>
                    ))}
                  </Td>
                  <Td className="whitespace-nowrap text-right">
                    <Button size="sm" variant="ghost" onClick={() => verify.mutate(b.name)} disabled={verify.isPending} aria-label={`Kiểm tra ${b.name}`}><ShieldCheck className="h-3.5 w-3.5" /> Kiểm tra</Button>
                    <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setDeleting(b)} aria-label={`Xóa ${b.name}`}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {verify.error && <ErrorBox error={verify.error} className="m-4" />}
      </Card>

      <Card>
        <CardHeader><CardTitle>Phục hồi dữ liệu</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm text-slate-600">
          <p>Phục hồi sẽ <b>thay toàn bộ dữ liệu hiện tại</b> bằng dữ liệu trong bản sao lưu, nên chỉ thực hiện bằng công cụ dòng lệnh trên máy chủ khi đã <b>dừng ứng dụng</b>. Công cụ tự kiểm tra mã SHA-256 và tự tạo một bản sao lưu “Trước phục hồi” trước khi ghi đè.</p>
          <pre className="overflow-x-auto rounded bg-slate-900 p-3 text-xs text-slate-100">{`pnpm --filter @sati/api backup:cli list
pnpm --filter @sati/api backup:cli verify <tên-bản-sao-lưu>
pnpm --filter @sati/api backup:cli restore <tên-bản-sao-lưu> --yes`}</pre>
          <p className="text-xs text-slate-500">Chi tiết từng bước (kể cả khi chạy bằng Docker) xem INSTALLATION_GUIDE.md, mục “Sao lưu và phục hồi”.</p>
        </CardContent>
      </Card>

      {verified && (
        <Dialog open onClose={() => setVerified(null)} title={`Kết quả kiểm tra: ${verified.name}`}>
          <div className="space-y-2 text-sm">
            <p className={verified.ok ? 'font-medium text-emerald-700' : 'font-medium text-red-700'} role="status">
              {verified.ok ? 'Bản sao lưu nguyên vẹn, dùng được để phục hồi.' : 'Bản sao lưu KHÔNG đạt – không nên dùng để phục hồi.'}
            </p>
            {verified.checks.map((c) => (
              <div key={c.check} className="flex gap-2">
                {c.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" /> : <XCircle className="h-4 w-4 shrink-0 text-red-500" />}
                <div><div>{c.check}</div><div className="text-xs text-slate-500">{c.detail}</div></div>
              </div>
            ))}
          </div>
        </Dialog>
      )}
      {deleting && (
        <Dialog open onClose={() => setDeleting(null)} title="Xóa bản sao lưu">
          <div className="space-y-3 text-sm">
            <p>Xóa vĩnh viễn bản sao lưu <span className="font-mono">{deleting.name}</span> ({formatDateTime(deleting.createdAt)})? Không thể hoàn tác.</p>
            {remove.error && <ErrorBox error={remove.error} />}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleting(null)}>Hủy</Button>
              <Button variant="destructive" onClick={() => remove.mutate(deleting.name)} disabled={remove.isPending}>Xóa bản sao lưu</Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
