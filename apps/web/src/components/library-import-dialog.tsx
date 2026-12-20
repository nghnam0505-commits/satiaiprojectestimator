'use client';
import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet, Download, Upload } from 'lucide-react';
import {
  LIBRARY_IMPORT_ACTIONS, LIBRARY_IMPORT_FIELDS, LIBRARY_IMPORT_KINDS, LIBRARY_IMPORT_PATHS,
  type LibraryImportAction, type LibraryImportKind,
} from '@sati/shared-types';
import { API_URL, api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Field, Input, Select } from '@/components/ui/input';
import { Table, Td, Th } from '@/components/ui/table';
import { ErrorBox } from '@/components/ui/states';

interface PreviewRow {
  row: number;
  values: Record<string, string | null>;
  errors: { field: string; message: string }[];
  warnings: { field: string; message: string }[];
  action: LibraryImportAction;
  reason: string | null;
  canForceCreate: boolean;
}
interface Preview {
  id: string;
  status: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
  fileName: string;
  sheetName: string;
  headerRow: number;
  mapping: Record<string, string>;
  rows: PreviewRow[];
  summary: { totalRows: number; readRows: number; truncated: boolean; rows: number; create: number; newVersion: number; skip: number; error: number; missingRequired: string[] };
  sheets: string[];
  headers: Record<string, string>;
}
interface ConfirmResult { result: { created: number; newVersions: number; skipped: number; errors: number; unitsCreated?: string[] } }

const ACTION_TONE: Record<LibraryImportAction, BadgeTone> = { CREATE: 'green', NEW_VERSION: 'blue', SKIP: 'slate', ERROR: 'red' };
/** Cột hiển thị trong bảng xem trước (ngoài cột Dòng / Hành động / Ghi chú). */
const PREVIEW_COLS: Record<LibraryImportKind, string[]> = {
  MATERIAL: ['code', 'name', 'unit', 'brand', 'model'],
  SUPPLIER: ['name', 'taxCode', 'phone', 'email'],
  NORM: ['code', 'name', 'normType', 'value', 'unit', 'baseUnit'],
  LABOR_RATE: ['code', 'name', 'unit', 'rate', 'referenceSource', 'effectiveFrom'],
};

/** Nút "Nhập từ Excel" + hộp thoại: tải file mẫu → chọn file → xem trước → xác nhận. */
export function LibraryImportButton({ kind, invalidate, note }: { kind: LibraryImportKind; invalidate: string[]; note?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} data-testid={`library-import-${LIBRARY_IMPORT_PATHS[kind]}`}>
        <FileSpreadsheet className="h-4 w-4" />Nhập từ Excel
      </Button>
      {open && <LibraryImportDialog kind={kind} invalidate={invalidate} note={note} onClose={() => setOpen(false)} />}
    </>
  );
}

function LibraryImportDialog({ kind, invalidate, note, onClose }: { kind: LibraryImportKind; invalidate: string[]; note?: string; onClose: () => void }) {
  const qc = useQueryClient();
  const path = LIBRARY_IMPORT_PATHS[kind];
  const label = LIBRARY_IMPORT_KINDS[kind].toLowerCase();
  const fields = LIBRARY_IMPORT_FIELDS[kind];
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [headerRow, setHeaderRow] = useState('1');
  const [sheetName, setSheetName] = useState('');
  const [mapping, setMapping] = useState<Record<string, string> | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [exclude, setExclude] = useState<Set<number>>(new Set());
  const [force, setForce] = useState<Set<number>>(new Set());
  const [done, setDone] = useState<ConfirmResult['result'] | null>(null);

  const run = useMutation({
    mutationFn: (opts: { mapping?: Record<string, string> | null; sheet?: string }) => {
      // Bản xem trước cũ chưa xác nhận → hủy (không để lại phiên nháp)
      if (preview?.status === 'DRAFT') api(`/library-imports/${path}/${preview.id}/cancel`, { method: 'POST' }).catch(() => {});
      const fd = new FormData();
      fd.append('file', file!);
      fd.append('headerRow', headerRow || '1');
      const sh = opts.sheet ?? sheetName;
      if (sh) fd.append('sheetName', sh);
      if (opts.mapping) fd.append('mapping', JSON.stringify(opts.mapping));
      return api<Preview>(`/library-imports/${path}/preview`, { method: 'POST', body: fd });
    },
    onSuccess: (p) => {
      setPreview(p);
      setMapping(p.mapping);
      setSheetName(p.sheetName);
      setExclude(new Set());
      setForce(new Set());
    },
  });
  const confirm = useMutation({
    mutationFn: () => api<ConfirmResult>(`/library-imports/${path}/${preview!.id}/confirm`, { method: 'POST', json: { excludeRows: [...exclude], forceCreateRows: [...force] } }),
    onSuccess: (r) => {
      setDone(r.result);
      for (const k of invalidate) qc.invalidateQueries({ queryKey: [k] });
    },
  });
  const cancel = useMutation({ mutationFn: () => api(`/library-imports/${path}/${preview!.id}/cancel`, { method: 'POST' }) });

  const close = () => {
    if (preview?.status === 'DRAFT' && !done) cancel.mutate();
    onClose();
  };
  const toggle = (set: Set<number>, setter: (s: Set<number>) => void, n: number) => {
    const s = new Set(set);
    if (s.has(n)) s.delete(n); else s.add(n);
    setter(s);
  };
  const willImport = (r: PreviewRow) =>
    !exclude.has(r.row) && (r.action === 'CREATE' || r.action === 'NEW_VERSION' || (r.action === 'SKIP' && force.has(r.row)));
  const count = preview ? preview.rows.filter(willImport).length : 0;
  const cols = PREVIEW_COLS[kind];
  const header = (key: string) => fields.find((f) => f.key === key)?.header ?? key;

  return (
    <Dialog open onClose={close} title={`Nhập ${label} từ Excel`} className="max-w-6xl">
      {done ? (
        <div className="space-y-3 text-sm" data-testid="library-import-done">
          <p className="font-medium text-emerald-700">
            Đã nhập xong: {done.created} tạo mới{done.newVersions ? `, ${done.newVersions} phiên bản mới` : ''}, {done.skipped} bỏ qua{done.errors ? `, ${done.errors} dòng lỗi không nhập` : ''}.
          </p>
          {!!done.unitsCreated?.length && <p className="text-slate-600">Đơn vị tính mới: {done.unitsCreated.join(', ')}.</p>}
          {(kind === 'NORM' || kind === 'LABOR_RATE') && (
            <p className="text-amber-700">Bản ghi mới / phiên bản mới ở trạng thái <b>chưa xác nhận</b> – người có thẩm quyền cần bấm “Xác nhận” trước khi dùng trong BOQ.</p>
          )}
          <div className="flex justify-end"><Button onClick={onClose}>Đóng</Button></div>
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          <div className="rounded-md bg-slate-50 p-3 text-slate-600">
            <p>
              1. Tải <a className="font-medium text-accent underline" href={`${API_URL}/library-imports/${path}/template`}><Download className="mr-1 inline h-3.5 w-3.5" />file mẫu</a> (sheet “Hướng dẫn” giải thích từng cột), hoặc dùng file sẵn có – hệ thống tự nhận cột theo tiêu đề.
              {' '}2. Chọn file và bấm <b>Xem trước</b>. 3. Kiểm tra từng dòng rồi bấm <b>Xác nhận nhập</b>. Dữ liệu đã có <b>không bị ghi đè</b>.
            </p>
            {note && <p className="mt-1">{note}</p>}
          </div>

          <div className="grid gap-3 md:grid-cols-[1fr_140px_200px_auto] md:items-end">
            <Field label="File Excel (.xlsx)">
              <input
                ref={fileRef} type="file" accept=".xlsx,.xlsm" aria-label="File Excel"
                className="block w-full text-sm file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-3 file:py-1.5"
                onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null); setMapping(null); setSheetName(''); }}
              />
            </Field>
            <Field label="Dòng tiêu đề">
              <Input type="number" min={1} value={headerRow} onChange={(e) => setHeaderRow(e.target.value)} aria-label="Dòng tiêu đề" />
            </Field>
            <Field label="Sheet">
              <Select value={sheetName} disabled={!preview} aria-label="Sheet" onChange={(e) => { setSheetName(e.target.value); run.mutate({ mapping: null, sheet: e.target.value }); }}>
                {preview ? preview.sheets.map((s) => <option key={s} value={s}>{s}</option>) : <option value="">(tự chọn)</option>}
              </Select>
            </Field>
            <Button onClick={() => run.mutate({ mapping: null })} disabled={!file || run.isPending}>
              <Upload className="h-4 w-4" />{run.isPending ? 'Đang đọc...' : 'Xem trước'}
            </Button>
          </div>
          {run.error && <ErrorBox error={run.error} />}

          {preview && mapping && (
            <>
              <details open={preview.summary.missingRequired.length > 0} className="rounded-md border border-slate-200 p-3">
                <summary className="cursor-pointer font-medium text-navy">Cột trong file (dòng {preview.headerRow}, sheet “{preview.sheetName}”)</summary>
                <div className="mt-2 grid gap-2 md:grid-cols-3">
                  {fields.map((f) => (
                    <Field key={f.key} label={`${f.header}${f.required ? ' *' : ''}`}>
                      <Select aria-label={`Cột cho ${f.header}`} value={mapping[f.key] ?? ''} onChange={(e) => {
                        const m = { ...mapping };
                        if (e.target.value) m[f.key] = e.target.value; else delete m[f.key];
                        setMapping(m);
                      }}>
                        <option value="">— Không dùng —</option>
                        {Object.entries(preview.headers).map(([col, h]) => <option key={col} value={col}>{col}: {h}</option>)}
                      </Select>
                    </Field>
                  ))}
                </div>
                <div className="mt-2 flex justify-end">
                  <Button size="sm" variant="outline" onClick={() => run.mutate({ mapping })} disabled={run.isPending}>Áp dụng cột đã chọn</Button>
                </div>
              </details>

              {preview.summary.missingRequired.length > 0 ? (
                <ErrorBox error={new Error(`Chưa chọn cột bắt buộc: ${preview.summary.missingRequired.join(', ')}. Chọn cột ở trên rồi bấm “Áp dụng cột đã chọn”.`)} />
              ) : (
                <>
                  <div className="flex flex-wrap gap-2" data-testid="library-import-summary">
                    <Badge tone="green">{preview.summary.create} tạo mới</Badge>
                    {kind !== 'MATERIAL' && kind !== 'SUPPLIER' && <Badge tone="blue">{preview.summary.newVersion} phiên bản mới</Badge>}
                    <Badge>{preview.summary.skip} bỏ qua</Badge>
                    <Badge tone="red">{preview.summary.error} lỗi</Badge>
                    {preview.summary.truncated && <Badge tone="amber">Chỉ đọc {preview.summary.readRows}/{preview.summary.totalRows} dòng đầu – chia nhỏ file</Badge>}
                  </div>
                  <div className="max-h-[50vh] overflow-auto rounded-md border border-slate-200">
                    <Table>
                      <thead className="sticky top-0 bg-white">
                        <tr>
                          <Th className="w-10">Nhập</Th><Th>Dòng</Th><Th>Hành động</Th>
                          {cols.map((c) => <Th key={c}>{header(c)}</Th>)}
                          <Th>Ghi chú</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.rows.map((r) => {
                          const canToggle = r.action === 'CREATE' || r.action === 'NEW_VERSION';
                          return (
                            <tr key={r.row} className={r.action === 'ERROR' ? 'bg-red-50/50' : undefined} data-testid={`import-row-${r.row}`}>
                              <Td>
                                {canToggle && <input type="checkbox" aria-label={`Nhập dòng ${r.row}`} checked={!exclude.has(r.row)} onChange={() => toggle(exclude, setExclude, r.row)} />}
                              </Td>
                              <Td className="tabular-nums">{r.row}</Td>
                              <Td><Badge tone={willImport(r) && r.action === 'SKIP' ? 'green' : ACTION_TONE[r.action]}>{willImport(r) && r.action === 'SKIP' ? 'Tạo mới' : LIBRARY_IMPORT_ACTIONS[r.action]}</Badge></Td>
                              {cols.map((c) => <Td key={c} className="max-w-[220px] truncate" title={r.values[c] ?? ''}>{r.values[c] ?? ''}</Td>)}
                              <Td className="min-w-[260px] text-xs">
                                {r.errors.map((e) => <p key={e.field + e.message} className="text-red-700">{e.message}</p>)}
                                {r.reason && r.action !== 'ERROR' && <p className="text-slate-600">{r.reason}</p>}
                                {r.warnings.map((w) => <p key={w.field + w.message} className="text-amber-700">{w.message}</p>)}
                                {r.canForceCreate && (
                                  <label className="mt-1 flex items-center gap-1 text-slate-700">
                                    <input type="checkbox" checked={force.has(r.row)} onChange={() => toggle(force, setForce, r.row)} />Vẫn tạo mới
                                  </label>
                                )}
                              </Td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </Table>
                  </div>
                  {confirm.error && <ErrorBox error={confirm.error} />}
                  <div className="flex items-center justify-end gap-2">
                    <span className="text-slate-500">Sẽ nhập {count} dòng</span>
                    <Button variant="outline" onClick={close}>Hủy</Button>
                    <Button variant="accent" onClick={() => confirm.mutate()} disabled={count === 0 || confirm.isPending || preview.status !== 'DRAFT'}>
                      {confirm.isPending ? 'Đang nhập...' : 'Xác nhận nhập'}
                    </Button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}
    </Dialog>
  );
}
