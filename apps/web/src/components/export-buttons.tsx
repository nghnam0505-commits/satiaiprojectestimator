'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { api, API_URL } from '@/lib/api';
import type { ExportFormat, ExportLog } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { ErrorBox } from '@/components/ui/states';

const FORMATS: { format: ExportFormat; label: string }[] = [
  { format: 'XLSX', label: 'Excel' },
  { format: 'DOCX', label: 'Word' },
  { format: 'PDF', label: 'PDF' },
];

/** Tải file đã xuất (trình duyệt tự lưu theo Content-Disposition). */
export function downloadExport(log: Pick<ExportLog, 'downloadPath'>) {
  const a = document.createElement('a');
  a.href = `${API_URL}${log.downloadPath}`;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Nút xuất XLSX / DOCX / PDF. Mỗi lần bấm tạo một file MỚI và ghi nhật ký xuất (không ghi đè file cũ).
 * `path` = endpoint POST (vd. /projects/:id/boq/export); `body` thêm vào yêu cầu (vd. revisionNo).
 */
export function ExportButtons({ path, body, label = 'Xuất', size = 'sm', testId }: { path: string; body?: Record<string, unknown>; label?: string; size?: 'sm' | 'default'; testId?: string }) {
  const qc = useQueryClient();
  const [last, setLast] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: (format: ExportFormat) => api<ExportLog>(path, { method: 'POST', json: { format, ...body } }),
    onSuccess: (log) => {
      setLast(log.fileName);
      qc.invalidateQueries({ queryKey: ['exports'] });
      downloadExport(log);
    },
  });
  return (
    <div className="flex flex-col items-end gap-1" data-testid={testId}>
      <div className="flex items-center gap-1">
        <span className="text-xs text-slate-500">{label}:</span>
        {FORMATS.map((f) => (
          <Button key={f.format} size={size} variant="outline" disabled={run.isPending} onClick={() => run.mutate(f.format)} aria-label={`${label} ${f.label}`}>
            <Download className="h-3.5 w-3.5" /> {f.label}
          </Button>
        ))}
      </div>
      {run.isPending && <span className="text-xs text-slate-500">Đang tạo file...</span>}
      {last && !run.isPending && <span className="text-xs text-emerald-700">Đã xuất: {last}</span>}
      {run.error && <ErrorBox error={run.error} />}
    </div>
  );
}
