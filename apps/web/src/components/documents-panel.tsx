'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileInput, FileSearch, History, Lock, ScanSearch, Trash2, Upload } from 'lucide-react';
import { ALLOWED_DOCUMENT_EXTENSIONS, DOCUMENT_CATEGORIES, DOCUMENT_CATEGORY_LABELS, isAllowedDocument } from '@sati/shared-types';
import { api, API_URL } from '@/lib/api';
import type { DocumentVersion, ProjectDocument } from '@/lib/types';
import { formatBytes, formatDateTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { ExcelStructureDialog } from './excel-structure-dialog';

const ACCEPT = ALLOWED_DOCUMENT_EXTENSIONS.map((e) => `.${e}`).join(',');

async function uploadForm(path: string, form: FormData) {
  return api<ProjectDocument & DocumentVersion>(path, { method: 'POST', body: form });
}

export function DocumentsPanel({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState<string>('OTHER');
  const [confidential, setConfidential] = useState(false);
  const [description, setDescription] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [versionsOf, setVersionsOf] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ProjectDocument | null>(null);
  const [excel, setExcel] = useState<{ documentId: string; versionNo: number } | null>(null);

  const docs = useQuery({ queryKey: ['documents', projectId], queryFn: () => api<ProjectDocument[]>(`/projects/${projectId}/documents`) });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['documents', projectId] });
    qc.invalidateQueries({ queryKey: ['project', projectId] });
  };

  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (!isAllowedDocument(file.name)) throw new Error(`Định dạng không hỗ trợ. Cho phép: ${ALLOWED_DOCUMENT_EXTENSIONS.join(', ')}`);
      const f = new FormData();
      f.append('file', file);
      f.append('category', category);
      f.append('isConfidential', String(confidential));
      if (description.trim()) f.append('description', description.trim());
      return uploadForm(`/projects/${projectId}/documents`, f);
    },
    onSuccess: (d) => {
      setNotice(d.duplicateOf ? `Đã tải lên. Lưu ý: nội dung trùng với tài liệu “${d.duplicateOf.title}” (phiên bản ${d.duplicateOf.versionNo}).` : `Đã tải lên “${d.title}”.`);
      setDescription('');
      if (fileRef.current) fileRef.current.value = '';
      refresh();
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => api(`/projects/${projectId}/documents/${id}?confirm=true`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleting(null);
      refresh();
    },
  });

  return (
    <Card id="ho-so" className="scroll-mt-4">
      <CardHeader><CardTitle>Hồ sơ và bản vẽ</CardTitle><span className="text-xs text-slate-500">Cho phép: {ALLOWED_DOCUMENT_EXTENSIONS.join(', ').toUpperCase()}</span></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid items-end gap-3 rounded-md bg-slate-50 p-3 md:grid-cols-5">
          <Field label="Loại hồ sơ">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              {DOCUMENT_CATEGORIES.map((c) => <option key={c} value={c}>{DOCUMENT_CATEGORY_LABELS[c]}</option>)}
            </Select>
          </Field>
          <Field label="Mô tả (tùy chọn)" className="md:col-span-2"><Input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          <label className="flex h-9 items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={confidential} onChange={(e) => setConfidential(e.target.checked)} /> Tài liệu mật
          </label>
          <div>
            <input ref={fileRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => e.target.files?.[0] && upload.mutate(e.target.files[0])} />
            <Button type="button" variant="accent" className="w-full" disabled={upload.isPending} onClick={() => fileRef.current?.click()}>
              <Upload className="h-4 w-4" /> {upload.isPending ? 'Đang tải lên...' : 'Chọn file tải lên'}
            </Button>
          </div>
        </div>
        {upload.error && <ErrorBox error={upload.error} />}
        {notice && !upload.error && <p className="text-xs text-emerald-700">{notice}</p>}

        {docs.isLoading && <Loading />}
        {docs.error && <ErrorBox error={docs.error} />}
        {docs.data?.length === 0 && <Empty>Chưa có tài liệu nào cho dự án này.</Empty>}
        {docs.data && docs.data.length > 0 && (
          <Table>
            <thead><tr><Th>Tài liệu</Th><Th>Loại</Th><Th>Phiên bản</Th><Th>Dung lượng</Th><Th>Cập nhật</Th><Th className="text-right">Thao tác</Th></tr></thead>
            <tbody>
              {docs.data.map((d) => {
                const v = d.latestVersion;
                return (
                  <tr key={d.id}>
                    <Td>
                      <div className="flex items-center gap-1.5 font-medium text-navy">
                        {d.isConfidential && <Lock className="h-3.5 w-3.5 text-red-600" aria-label="Tài liệu mật" />}
                        {d.title}
                      </div>
                      {d.description && <div className="text-xs text-slate-500">{d.description}</div>}
                    </Td>
                    <Td><Badge>{DOCUMENT_CATEGORY_LABELS[d.category]}</Badge></Td>
                    <Td className="num">v{d.currentVersionNo}</Td>
                    <Td className="num whitespace-nowrap">{v ? formatBytes(v.sizeBytes) : '—'}</Td>
                    <Td className="whitespace-nowrap text-xs">{v ? formatDateTime(v.createdAt) : '—'}</Td>
                    <Td className="whitespace-nowrap text-right">
                      {v && (
                        <a href={`${API_URL}/projects/${projectId}/documents/${d.id}/versions/${v.versionNo}/download`} title="Tải xuống">
                          <Button size="icon" variant="ghost" type="button"><Download className="h-4 w-4" /></Button>
                        </a>
                      )}
                      {v?.extension === 'xlsx' && (
                        <Button size="icon" variant="ghost" title="Xem cấu trúc Excel" onClick={() => setExcel({ documentId: d.id, versionNo: v.versionNo })}>
                          <FileSearch className="h-4 w-4" />
                        </Button>
                      )}
                      {v && ['xlsx', 'xlsm'].includes(v.extension) && (
                        <Link href={`/imports/new?projectId=${projectId}&documentId=${d.id}&versionNo=${v.versionNo}`} title="Import vào thư viện vật tư">
                          <Button size="sm" variant="ghost" type="button"><FileInput className="h-4 w-4" /> Import</Button>
                        </Link>
                      )}
                      {v && ['dxf', 'dwg'].includes(v.extension) && (
                        <Link href={`/projects/${projectId}/drawings`} title="Phân tích bản vẽ CAD (đếm block, chiều dài, diện tích)">
                          <Button size="sm" variant="ghost" type="button"><ScanSearch className="h-4 w-4" /> Phân tích</Button>
                        </Link>
                      )}
                      <Button size="icon" variant="ghost" title="Phiên bản" onClick={() => setVersionsOf(d.id)}><History className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" title="Xóa" onClick={() => setDeleting(d)}><Trash2 className="h-4 w-4 text-red-600" /></Button>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </CardContent>

      {versionsOf && <VersionsDialog projectId={projectId} documentId={versionsOf} onClose={() => setVersionsOf(null)} onChanged={refresh} />}
      {excel && <ExcelStructureDialog projectId={projectId} documentId={excel.documentId} versionNo={excel.versionNo} onClose={() => setExcel(null)} />}
      <Dialog open={!!deleting} onClose={() => setDeleting(null)} title="Xác nhận xóa tài liệu">
        <p className="text-sm">Xóa tài liệu <b>{deleting?.title}</b> khỏi danh sách dự án?</p>
        <p className="mt-1 text-xs text-slate-500">File và lịch sử phiên bản vẫn được giữ trong kho lưu trữ để phục hồi/kiểm tra.</p>
        {remove.error && <ErrorBox error={remove.error} className="mt-3" />}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDeleting(null)}>Hủy</Button>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>Xóa</Button>
        </div>
      </Dialog>
    </Card>
  );
}

function VersionsDialog({ projectId, documentId, onClose, onChanged }: { projectId: string; documentId: string; onClose: () => void; onChanged: () => void }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const doc = useQuery({ queryKey: ['document', documentId], queryFn: () => api<ProjectDocument>(`/projects/${projectId}/documents/${documentId}`) });
  const add = useMutation({
    mutationFn: (file: File) => {
      const f = new FormData();
      f.append('file', file);
      if (note.trim()) f.append('note', note.trim());
      return uploadForm(`/projects/${projectId}/documents/${documentId}/versions`, f);
    },
    onSuccess: () => {
      setNote('');
      qc.invalidateQueries({ queryKey: ['document', documentId] });
      onChanged();
    },
  });
  return (
    <Dialog open onClose={onClose} title={`Phiên bản – ${doc.data?.title ?? ''}`} className="max-w-3xl">
      {doc.isLoading && <Loading />}
      {doc.data && (
        <>
          <Table className="text-xs">
            <thead><tr><Th>Phiên bản</Th><Th>Tên file</Th><Th>Dung lượng</Th><Th>SHA-256</Th><Th>Ngày tải</Th><Th>Ghi chú</Th><Th /></tr></thead>
            <tbody>
              {doc.data.versions?.map((v) => (
                <tr key={v.id}>
                  <Td>v{v.versionNo}</Td>
                  <Td>{v.originalFileName}</Td>
                  <Td className="whitespace-nowrap">{formatBytes(v.sizeBytes)}</Td>
                  <Td className="font-mono" title={v.sha256}>{v.sha256.slice(0, 12)}…</Td>
                  <Td className="whitespace-nowrap">{formatDateTime(v.createdAt)}</Td>
                  <Td>{v.note ?? ''}</Td>
                  <Td><a className="text-accent hover:underline" href={`${API_URL}/projects/${projectId}/documents/${documentId}/versions/${v.versionNo}/download`}>Tải</a></Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <div className="mt-4 flex items-end gap-2">
            <Field label="Ghi chú phiên bản mới" className="flex-1"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <input ref={fileRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => e.target.files?.[0] && add.mutate(e.target.files[0])} />
            <Button variant="accent" disabled={add.isPending} onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" /> Tải phiên bản mới</Button>
          </div>
          {add.error && <ErrorBox error={add.error} className="mt-3" />}
        </>
      )}
    </Dialog>
  );
}
