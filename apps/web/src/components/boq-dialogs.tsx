'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BOQ_ITEM_TYPES } from '@sati/shared-types';
import { api } from '@/lib/api';
import { parseBoqPaste, PASTE_COLUMNS, PASTE_COLUMN_LABELS } from '@/lib/boq';
import { formatDateTime, formatNumber, formatVnd } from '@/lib/format';
import { useDisciplines } from '@/lib/queries';
import type { AuditEntry, BoqCategory, BoqItem, BoqItemSource, BoqItemType, BoqRevision, BoqRevisionInfo, ImportBatch } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { Table, Td, Th } from '@/components/ui/table';

const base = (projectId: string) => `/projects/${projectId}/boq`;

export function CategoryDialog({ open, onClose, projectId, onSaved }: { open: boolean; onClose: () => void; projectId: string; onSaved: () => void }) {
  const disciplines = useDisciplines();
  const [disciplineId, setDisciplineId] = useState('');
  const [name, setName] = useState('');
  useEffect(() => {
    if (open) setName('');
  }, [open]);
  const save = useMutation({
    mutationFn: () => api(`${base(projectId)}/categories`, { method: 'POST', json: { disciplineId: disciplineId || disciplines.data?.[0]?.id, name } }),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  return (
    <Dialog open={open} onClose={onClose} title="Thêm nhóm (hạng mục)">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Bộ môn">
          <Select value={disciplineId || disciplines.data?.[0]?.id || ''} onChange={(e) => setDisciplineId(e.target.value)} aria-label="Bộ môn">
            {disciplines.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        </Field>
        <Field label="Tên nhóm"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="vd. Hệ thống camera tầng 1" aria-label="Tên nhóm" /></Field>
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Hủy</Button>
          <Button type="submit" disabled={save.isPending}>Thêm nhóm</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function PasteDialog({ open, onClose, projectId, categories, categoryId, onSaved }: { open: boolean; onClose: () => void; projectId: string; categories: BoqCategory[]; categoryId?: string; onSaved: () => void }) {
  const [text, setText] = useState('');
  const [cat, setCat] = useState('');
  const [itemType, setItemType] = useState<BoqItemType>('MATERIAL');
  const [costNote, setCostNote] = useState('');
  useEffect(() => {
    if (open) {
      setText('');
      setCat(categoryId ?? categories[0]?.id ?? '');
    }
  }, [open, categoryId, categories]);
  const parsed = useMemo(() => parseBoqPaste(text), [text]);
  const hasCost = parsed.rows.some((r) => r.unitCost);
  const save = useMutation({
    mutationFn: () => api<{ created: number }>(`${base(projectId)}/paste`, {
      method: 'POST',
      json: { categoryId: cat, itemType, costNote: hasCost ? costNote : undefined, rows: parsed.rows.map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== ''))) },
    }),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  return (
    <Dialog open={open} onClose={onClose} title="Dán nhiều dòng từ Excel" className="max-w-4xl">
      <div className="space-y-3">
        <p className="text-xs text-slate-600">
          Chọn vùng trong Excel rồi dán (Ctrl+V) vào ô dưới. Thứ tự cột: <b>{PASTE_COLUMNS.map((c) => PASTE_COLUMN_LABELS[c]).join(' | ')}</b>.
          Số theo kiểu Việt Nam (1.234,5). Khối lượng dán vào được ghi là “nhập thủ công”.
        </p>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Vào nhóm">
            <Select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Nhóm dán">
              {categories.map((c) => <option key={c.id} value={c.id}>{c.discipline.name} › {c.code} {c.name}</option>)}
            </Select>
          </Field>
          <Field label="Loại dòng">
            <Select value={itemType} onChange={(e) => setItemType(e.target.value as BoqItemType)}>
              {Object.entries(BOQ_ITEM_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          {hasCost && <Field label="Nguồn giá vốn (bắt buộc)"><Input value={costNote} onChange={(e) => setCostNote(e.target.value)} aria-label="Nguồn giá dán" placeholder="vd. Báo giá NCC A 20/11" /></Field>}
        </div>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} className="min-h-[120px] font-mono text-xs" placeholder="Dán dữ liệu tại đây..." aria-label="Dữ liệu dán" />
        {parsed.errors.length > 0 && <ErrorBox error={new Error(parsed.errors.join(' · '))} />}
        {parsed.rows.length > 0 && (
          <div className="max-h-60 overflow-y-auto">
            <Table className="text-xs">
              <thead><tr>{PASTE_COLUMNS.map((c) => <Th key={c}>{PASTE_COLUMN_LABELS[c]}</Th>)}</tr></thead>
              <tbody>
                {parsed.rows.slice(0, 100).map((r, i) => (
                  <tr key={i}>
                    {PASTE_COLUMNS.map((c) => (
                      <Td key={c} className={c === 'quantity' || c === 'unitCost' ? 'num' : ''}>
                        {c === 'quantity' ? formatNumber(r.quantity) : c === 'unitCost' ? (r.unitCost ? formatVnd(r.unitCost) : '—') : r[c]}
                      </Td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex items-center justify-end gap-2">
          <span className="mr-auto text-xs text-slate-500">{parsed.rows.length} dòng sẽ được thêm</span>
          <Button variant="outline" onClick={onClose}>Hủy</Button>
          <Button onClick={() => save.mutate()} disabled={!parsed.rows.length || parsed.errors.length > 0 || save.isPending}>Thêm {parsed.rows.length} dòng</Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Hỏi nguồn giá khi sửa nhanh ô đơn giá vốn. */
export function CostNoteDialog({ open, onClose, onSubmit, value }: { open: boolean; onClose: () => void; onSubmit: (note: string) => void; value: string }) {
  const [note, setNote] = useState('');
  useEffect(() => {
    if (open) setNote('');
  }, [open]);
  return (
    <Dialog open={open} onClose={onClose} title="Nguồn của giá vốn">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (note.trim()) onSubmit(note.trim()); }}>
        <p className="text-sm text-slate-600">Giá vốn {formatVnd(value)} nhập tay – ghi rõ lấy từ đâu (báo giá NCC, ngày...). Giá thị trường hoặc giá trúng thầu không phải giá vốn.</p>
        <Input autoFocus value={note} onChange={(e) => setNote(e.target.value)} aria-label="Nguồn giá vốn nhập tay" placeholder="vd. Báo giá NCC A ngày 20/11/2026" />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Hủy</Button>
          <Button type="submit" disabled={!note.trim()}>Lưu giá vốn</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function UnlockDialog({ open, onClose, projectId, itemIds, onSaved }: { open: boolean; onClose: () => void; projectId: string; itemIds: string[]; onSaved: () => void }) {
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (open) setReason('');
  }, [open]);
  const save = useMutation({
    mutationFn: () => api(`${base(projectId)}/unlock`, { method: 'POST', json: { itemIds, reason } }),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  return (
    <Dialog open={open} onClose={onClose} title={`Mở khóa ${itemIds.length} dòng đã duyệt`}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Lý do mở khóa (bắt buộc, được lưu lịch sử)"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Lý do mở khóa" /></Field>
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Hủy</Button>
          <Button type="submit" disabled={save.isPending}>Mở khóa</Button>
        </div>
      </form>
    </Dialog>
  );
}

const SOURCE_LABEL: Record<BoqItemSource['sourceType'], string> = { MANUAL: 'Nhập tay', EXCEL_IMPORT: 'Import Excel', DRAWING: 'Bản vẽ', AI_SUGGESTION: 'AI đề xuất', DESIGN: 'Phương án thiết kế' };
const VERIFY: Record<string, string> = { UNVERIFIED: 'Chưa kiểm tra', USER_ENTERED: 'Người dùng nhập', USER_CONFIRMED: 'Người dùng đã xác nhận' };

/** Truy vết: nguồn khối lượng, nguồn giá, lịch sử duyệt và thay đổi của một dòng. */
export function TraceDialog({ open, onClose, projectId, item }: { open: boolean; onClose: () => void; projectId: string; item: BoqItem | null }) {
  const q = useQuery({
    queryKey: ['boq-history', item?.id, item?.updatedAt],
    queryFn: () => api<{ sources: BoqItemSource[]; approvals: { id: string; action: string; note: string | null; createdAt: string }[]; audit: AuditEntry[] }>(`${base(projectId)}/items/${item!.id}/history`),
    enabled: open && !!item,
  });
  if (!item) return null;
  return (
    <Dialog open={open} onClose={onClose} title={`Truy vết ${item.code} – ${item.name}`} className="max-w-3xl">
      <div className="space-y-4 text-sm">
        <section>
          <h4 className="mb-1 font-semibold text-navy">Khối lượng</h4>
          <p>{item.quantity !== null ? <><b>{formatNumber(item.quantity)}</b> {item.unitName ?? ''}</> : <span className="text-amber-700">Chưa xác định</span>}</p>
          {item.formulaText && <p className="text-slate-600">Cách tính: {item.formulaText}</p>}
          {item.factor && <p className="text-amber-800">Hệ số {item.factor} – {item.factorConfirmed ? 'đã được người dùng xác nhận' : 'chưa xác nhận'}</p>}
        </section>
        <section>
          <h4 className="mb-1 font-semibold text-navy">Nguồn dữ liệu</h4>
          {(q.data?.sources ?? item.sources).length === 0 ? <p className="text-slate-500">Nhập tay trên bảng BOQ (không có tài liệu gốc).</p> : (
            <ul className="space-y-1">
              {(q.data?.sources ?? item.sources).map((s) => (
                <li key={s.id} className="rounded border border-slate-200 p-2">
                  <Badge tone="navy">{SOURCE_LABEL[s.sourceType]}</Badge>{' '}
                  {s.fileName && <>File <b>{s.fileName}</b>{s.documentVersionNo ? ` (phiên bản ${s.documentVersionNo})` : ''} </>}
                  {s.sheetOrPage && <>· sheet/trang “{s.sheetOrPage}” </>}
                  {s.layer && <>· layer {s.layer} </>}
                  {s.reference && <>· {s.reference}</>}
                  <div className="text-xs text-slate-500">{s.method} · {VERIFY[s.verificationStatus] ?? s.verificationStatus} · {formatDateTime(s.createdAt)}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h4 className="mb-1 font-semibold text-navy">Giá vốn</h4>
          <p>{item.unitCost ? formatVnd(item.unitCost) : <span className="text-amber-700">Chưa có giá vốn</span>} {item.costNote && <span className="text-slate-600">– {item.costNote}</span>}</p>
          {item.material && <p className="text-xs text-slate-500">Vật tư thư viện: <Link className="text-accent hover:underline" href={`/materials/${item.material.id}`}>{item.material.code} – {item.material.name}</Link></p>}
        </section>
        <section>
          <h4 className="mb-1 font-semibold text-navy">Lịch sử</h4>
          {q.isLoading && <Loading />}
          {q.error && <ErrorBox error={q.error} />}
          {q.data && (
            <ul className="max-h-56 space-y-1 overflow-y-auto text-xs">
              {q.data.approvals.map((a) => <li key={a.id}><Badge tone={a.action === 'APPROVE' ? 'green' : 'amber'}>{a.action === 'APPROVE' ? 'Duyệt' : 'Mở khóa'}</Badge> {formatDateTime(a.createdAt)} {a.note && `– ${a.note}`}</li>)}
              {q.data.audit.map((a) => <li key={a.id} className="text-slate-600">{formatDateTime(a.createdAt)} · {a.action}</li>)}
            </ul>
          )}
        </section>
      </div>
    </Dialog>
  );
}

export function RevisionsDialog({ open, onClose, projectId, revisions, hasUnsavedChanges, onSaved }: { open: boolean; onClose: () => void; projectId: string; revisions: BoqRevisionInfo[]; hasUnsavedChanges: boolean; onSaved: () => void }) {
  const [note, setNote] = useState('');
  const [view, setView] = useState<number | null>(null);
  useEffect(() => {
    if (open) {
      setNote('');
      setView(null);
    }
  }, [open]);
  const save = useMutation({
    mutationFn: () => api<BoqRevisionInfo>(`${base(projectId)}/revisions`, { method: 'POST', json: { note } }),
    onSuccess: () => {
      setNote('');
      onSaved();
    },
  });
  const rev = useQuery({ queryKey: ['boq-revision', projectId, view], queryFn: () => api<BoqRevision>(`${base(projectId)}/revisions/${view}`), enabled: open && view !== null });
  return (
    <Dialog open={open} onClose={onClose} title="Phiên bản BOQ" className="max-w-4xl">
      <div className="space-y-4">
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <Field label="Ghi chú phiên bản mới" className="flex-1"><Input value={note} onChange={(e) => setNote(e.target.value)} aria-label="Ghi chú phiên bản" placeholder="vd. Bản gửi KS kiểm tra" /></Field>
          <Button type="submit" disabled={save.isPending || !hasUnsavedChanges}>Lưu phiên bản</Button>
        </form>
        {!hasUnsavedChanges && <p className="text-xs text-slate-500">Không có thay đổi kể từ phiên bản gần nhất.</p>}
        {save.error && <ErrorBox error={save.error} />}
        <p className="text-xs text-slate-500">Phiên bản đã lưu là bản chụp cố định – không sửa, không xóa được.</p>
        {revisions.length === 0 ? <Empty>Chưa lưu phiên bản nào.</Empty> : (
          <Table className="text-xs">
            <thead><tr><Th>Phiên bản</Th><Th>Thời gian</Th><Th>Số dòng</Th><Th className="text-right">Tổng giá vốn</Th><Th>Ghi chú</Th><Th /></tr></thead>
            <tbody>
              {revisions.map((r) => (
                <tr key={r.id}>
                  <Td>R{r.revisionNo}</Td><Td>{formatDateTime(r.createdAt)}</Td><Td>{r.itemCount}</Td>
                  <Td className="num text-right">{formatVnd(r.totalCost)}</Td><Td>{r.note ?? '—'}</Td>
                  <Td><Button size="sm" variant="ghost" onClick={() => setView(r.revisionNo)}>Xem</Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {view !== null && (
          <div className="rounded border border-slate-200">
            <div className="border-b border-slate-100 px-3 py-2 text-sm font-semibold text-navy">Nội dung phiên bản R{view}</div>
            {rev.isLoading && <Loading />}
            {rev.error && <ErrorBox error={rev.error} className="m-2" />}
            {rev.data && (
              <div className="max-h-72 overflow-y-auto">
                <Table className="text-xs">
                  <thead><tr><Th>Mã</Th><Th>Nhóm</Th><Th>Tên</Th><Th>ĐVT</Th><Th className="text-right">KL</Th><Th className="text-right">Đơn giá vốn</Th><Th className="text-right">Thành tiền</Th></tr></thead>
                  <tbody>
                    {rev.data.snapshot.items.map((i) => (
                      <tr key={i.id}>
                        <Td>{i.code}</Td><Td>{rev.data!.snapshot.categories.find((c) => c.id === i.categoryId)?.code}</Td><Td>{i.name}</Td><Td>{i.unitName}</Td>
                        <Td className="num text-right">{formatNumber(i.quantity)}</Td><Td className="num text-right">{formatVnd(i.unitCost)}</Td><Td className="num text-right">{formatVnd(i.costAmount)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}

export function FromImportDialog({ open, onClose, projectId, onSaved }: { open: boolean; onClose: () => void; projectId: string; onSaved: () => void }) {
  const disciplines = useDisciplines();
  const imports = useQuery({ queryKey: ['imports', projectId], queryFn: () => api<ImportBatch[]>(`/imports?projectId=${projectId}`), enabled: open });
  const confirmed = imports.data?.filter((b) => b.status === 'CONFIRMED') ?? [];
  const [batchId, setBatchId] = useState('');
  const [disciplineId, setDisciplineId] = useState('');
  const [itemType, setItemType] = useState<BoqItemType>('MATERIAL');
  const save = useMutation({
    mutationFn: () => api<{ created: number; withCost: number; categories: number }>(`${base(projectId)}/from-import`, {
      method: 'POST', json: { importBatchId: batchId || confirmed[0]?.id, disciplineId: disciplineId || disciplines.data?.[0]?.id, itemType },
    }),
    onSuccess: () => onSaved(),
  });
  const { reset } = save;
  useEffect(() => {
    if (open) reset();
  }, [open, reset]);
  return (
    <Dialog open={open} onClose={onClose} title="Tạo dòng BOQ từ dữ liệu import Excel">
      <div className="space-y-3">
        <p className="text-xs text-slate-600">Chỉ dùng phiên import đã xác nhận. Mỗi dòng giữ nguồn: file, sheet, số dòng gốc. Giá vốn lấy từ báo giá trong thư viện khi cùng đơn vị tính – không dùng giá bán, giá thị trường.</p>
        {imports.isLoading && <Loading />}
        {imports.data && confirmed.length === 0 && (
          <div className="space-y-3 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-slate-700" data-testid="from-import-empty">
            <p className="font-medium text-amber-800">Dự án chưa có phiên import Excel nào đã xác nhận.</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Mở trang dự án → mục <b>Hồ sơ và bản vẽ</b>, tải file bảng dự toán / báo giá (.xlsx).</li>
              <li>Bấm nút <b>Import</b> trên file đó: chọn sheet, dòng tiêu đề, gán cột (tên, ĐVT, số lượng, đơn giá…) và xem trước.</li>
              <li>Bấm <b>Xác nhận</b> để lưu phiên import.</li>
              <li>Quay lại đây, bấm <b>Tạo từ import Excel</b> và chọn phiên vừa xác nhận.</li>
            </ol>
            {imports.data.some((b) => b.status === 'DRAFT') && (
              <p>
                Có {imports.data.filter((b) => b.status === 'DRAFT').length} phiên import đang <b>chờ xác nhận</b>:{' '}
                {imports.data.filter((b) => b.status === 'DRAFT').slice(0, 3).map((b, i) => (
                  <span key={b.id}>{i > 0 && ', '}<Link className="text-accent underline" href={`/imports/${b.id}`}>{b.fileName}</Link></span>
                ))}
              </p>
            )}
            <div className="flex justify-end">
              <Link href={`/projects/${projectId}#ho-so`}><Button size="sm" type="button">Đến mục Hồ sơ và bản vẽ</Button></Link>
            </div>
          </div>
        )}
        {confirmed.length > 0 && (
          <>
            <Field label="Phiên import">
              <Select value={batchId || confirmed[0].id} onChange={(e) => setBatchId(e.target.value)} aria-label="Phiên import">
                {confirmed.map((b) => <option key={b.id} value={b.id}>{b.fileName} · “{b.sheetName}” · {formatDateTime(b.confirmedAt)}</option>)}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Bộ môn">
                <Select value={disciplineId || disciplines.data?.[0]?.id || ''} onChange={(e) => setDisciplineId(e.target.value)} aria-label="Bộ môn import">
                  {disciplines.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
              <Field label="Loại dòng">
                <Select value={itemType} onChange={(e) => setItemType(e.target.value as BoqItemType)}>
                  {Object.entries(BOQ_ITEM_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </Field>
            </div>
          </>
        )}
        {save.error && <ErrorBox error={save.error} />}
        {save.data && <p className="rounded bg-emerald-50 p-2 text-sm text-emerald-800">Đã tạo {save.data.created} dòng trong {save.data.categories} nhóm; {save.data.withCost} dòng có giá vốn từ thư viện.</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>{save.data ? 'Đóng' : 'Hủy'}</Button>
          {!save.data && <Button onClick={() => save.mutate()} disabled={!confirmed.length || save.isPending}>Tạo dòng BOQ</Button>}
        </div>
      </div>
    </Dialog>
  );
}
