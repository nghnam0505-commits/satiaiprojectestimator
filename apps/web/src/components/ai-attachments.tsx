'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { FileText, ImageIcon, Lock } from 'lucide-react';
import { api } from '@/lib/api';
import type { ProjectDocument } from '@/lib/types';
import { Input, Select } from '@/components/ui/input';
import { Loading } from '@/components/ui/states';

/** TEXT = chữ trích từ PDF; IMAGE = ảnh trang (cần model đọc ảnh); OCR = nhận dạng chữ cục bộ (Tesseract) rồi gửi chữ */
export type AttachMode = 'TEXT' | 'IMAGE' | 'OCR';
export type Attach = { mode: AttachMode; pages: string };
export const parsePages = (s: string) => [...new Set(s.split(/[,\s]+/).map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))];
export const toAttachments = (attach: Record<string, Attach>) =>
  Object.entries(attach).map(([documentId, a]) => ({ documentId, mode: a.mode, ...(parsePages(a.pages).length ? { pages: parsePages(a.pages) } : {}) }));
export const ATTACH_MODE_LABEL: Record<AttachMode, string> = { TEXT: 'chữ', IMAGE: 'ảnh', OCR: 'OCR' };

/** Chọn tài liệu gửi kèm cho AI – chỉ gửi khi người dùng chọn và bấm gửi. */
export function AttachmentPicker({ projectId, value, onChange }: { projectId: string; value: Record<string, Attach>; onChange: (v: Record<string, Attach>) => void }) {
  const docs = useQuery({ queryKey: ['documents', projectId], queryFn: () => api<ProjectDocument[]>(`/projects/${projectId}/documents`) });
  const usable = (docs.data ?? []).filter((d) => d.latestVersion && ['pdf', 'png', 'jpg', 'jpeg'].includes(d.latestVersion.extension));
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">
        Chỉ gửi khi bạn chọn và bấm gửi. PDF: chữ trích từ trang, ảnh trang (cần model đọc ảnh) hoặc OCR (nhận dạng chữ trên máy chủ công ty – dùng cho bản scan, kết quả có thể sai). Tài liệu <Lock className="inline h-3 w-3 text-red-600" /> mật sẽ hỏi xác nhận trước khi gửi ra AI bên ngoài.
      </p>
      {docs.isLoading && <Loading />}
      {usable.length === 0 && !docs.isLoading && <p className="text-xs text-slate-500">Dự án chưa có PDF/ảnh. <Link className="text-accent hover:underline" href={`/projects/${projectId}`}>Tải hồ sơ</Link></p>}
      {usable.map((d) => {
        const a = value[d.id];
        const isImg = d.latestVersion!.extension !== 'pdf';
        return (
          <div key={d.id} className="rounded border border-slate-100 p-2 text-sm">
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={!!a} aria-label={`Gửi kèm ${d.title}`} onChange={(e) => {
                const n = { ...value };
                if (e.target.checked) n[d.id] = { mode: isImg ? 'IMAGE' : 'TEXT', pages: '' }; else delete n[d.id];
                onChange(n);
              }} />
              <span className="min-w-0">
                {isImg ? <ImageIcon className="mr-1 inline h-3.5 w-3.5" /> : <FileText className="mr-1 inline h-3.5 w-3.5" />}
                {d.title}{d.isConfidential && <Lock className="ml-1 inline h-3.5 w-3.5 text-red-600" aria-label="Tài liệu mật" />}
                <span className="block text-xs text-slate-400">v{d.latestVersion!.versionNo} · {d.latestVersion!.originalFileName}</span>
              </span>
            </label>
            {a && (
              <div className="mt-2 grid grid-cols-2 gap-1">
                <Select value={a.mode} onChange={(e) => onChange({ ...value, [d.id]: { ...a, mode: e.target.value as AttachMode } })} aria-label="Cách gửi">
                  {!isImg && <option value="TEXT">Chữ trích</option>}
                  <option value="IMAGE">{isImg ? 'Ảnh' : 'Ảnh trang'}</option>
                  <option value="OCR">OCR (bản scan)</option>
                </Select>
                {!isImg && <Input placeholder="Trang: 1,2" value={a.pages} onChange={(e) => onChange({ ...value, [d.id]: { ...a, pages: e.target.value } })} aria-label="Trang" />}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
