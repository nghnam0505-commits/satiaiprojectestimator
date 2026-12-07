'use client';
import Link from 'next/link';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { IMPORT_COLUMN_ROLES, type ImportColumnRole } from '@sati/shared-types';
import { api } from '@/lib/api';
import type { ImportBatch } from '@/lib/types';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, Td, Th } from '@/components/ui/table';
import { ErrorBox, Loading } from '@/components/ui/states';

interface Column { column: string; header: string; group: string | null; suggested_role: string | null; price_type: string | null; price_type_label: string | null }
interface Sheet { name: string; header_row: number | null; data_start_row: number | null; max_row: number; columns: Column[]; issues: unknown[]; warnings: string[] }
interface Report { fileName: string; sheets: Sheet[]; note: string }

/** Gợi ý vai trò cột từ kết quả phân tích cấu trúc. Chỉ là gợi ý – người dùng phải kiểm tra. */
function suggest(cols: Column[]): Record<string, ImportColumnRole> {
  const out: Record<string, ImportColumnRole> = {};
  const used = new Set<ImportColumnRole>();
  const take = (c: string, r: ImportColumnRole) => {
    if (used.has(r)) return (out[c] = 'ignore');
    used.add(r);
    out[c] = r;
  };
  for (const c of cols) {
    const r = c.suggested_role;
    const p = c.price_type;
    if (r && ['line_no', 'description', 'origin', 'unit', 'brand', 'model', 'note', 'quantity'].includes(r)) take(c.column, r as ImportColumnRole);
    else if (r === 'unit_price' && p === 'purchase') take(c.column, 'purchase_unit_price');
    else if (r === 'unit_price' && p === 'selling') take(c.column, 'selling_unit_price');
    else if (r === 'unit_price' && p === 'market') take(c.column, 'market_unit_price');
    else if (r === 'unit_price' && p === 'awarded_bid') take(c.column, 'awarded_unit_price');
    else if (r === 'amount' && p === 'purchase') take(c.column, 'purchase_amount');
    else if (r === 'amount' && p === 'selling') take(c.column, 'selling_amount');
    else out[c.column] = 'ignore';
  }
  return out;
}

function Wizard() {
  const router = useRouter();
  const sp = useSearchParams();
  const projectId = sp.get('projectId') ?? '';
  const documentId = sp.get('documentId') ?? '';
  const versionNo = Number(sp.get('versionNo') ?? '1');
  const report = useQuery({
    queryKey: ['excel-structure', documentId, versionNo],
    queryFn: () => api<Report>(`/projects/${projectId}/documents/${documentId}/versions/${versionNo}/excel-structure`),
    enabled: !!projectId && !!documentId,
  });
  const [sheetName, setSheetName] = useState('');
  const sheet = useMemo(() => report.data?.sheets.find((s) => s.name === sheetName), [report.data, sheetName]);
  const [headerRow, setHeaderRow] = useState('');
  const [dataStartRow, setDataStartRow] = useState('');
  const [dataEndRow, setDataEndRow] = useState('');
  const [merge, setMerge] = useState(true);
  const [mapping, setMapping] = useState<Record<string, ImportColumnRole>>({});

  useEffect(() => {
    if (report.data && !sheetName) setSheetName(report.data.sheets[0]?.name ?? '');
  }, [report.data, sheetName]);
  useEffect(() => {
    if (!sheet) return;
    setHeaderRow(String(sheet.header_row ?? 1));
    setDataStartRow(String(sheet.data_start_row ?? (sheet.header_row ?? 1) + 1));
    setDataEndRow('');
    setMapping(suggest(sheet.columns));
  }, [sheet]);

  const roles: ImportColumnRole[] = Object.values(mapping).filter((r) => r !== 'ignore');
  const dupRoles = roles.filter((r, i) => roles.indexOf(r) !== i);
  const create = useMutation({
    mutationFn: () => api<ImportBatch>('/imports', {
      method: 'POST',
      json: { projectId, documentId, versionNo, sheetName, headerRow, dataStartRow, dataEndRow: dataEndRow || undefined, columnMapping: mapping, mergeContinuationRows: merge },
    }),
    onSuccess: (b) => router.push(`/imports/${b.id}`),
  });

  if (!projectId || !documentId) return <ErrorBox error={new Error('Thiếu thông tin tài liệu. Hãy mở Import từ danh sách hồ sơ của dự án.')} />;
  return (
    <div className="space-y-5">
      <PageHeader title="Import SatiGroup Estimate" description={report.data ? `File: ${report.data.fileName}` : 'Đang đọc cấu trúc file...'} />
      <p className="text-xs text-slate-500">
        Bước 1/2: chọn sheet, dòng tiêu đề và vai trò từng cột. Bấm <b>Xem trước</b> để kiểm tra lỗi – chưa có dữ liệu nào được ghi vào thư viện cho đến khi anh/chị xác nhận ở bước 2.
        {' '}<Link className="text-accent hover:underline" href={`/projects/${projectId}`}>← Quay lại dự án</Link>
      </p>
      {report.isLoading && <Loading text="Đang phân tích file Excel..." />}
      {report.error && <ErrorBox error={report.error} />}
      {report.data && (
        <>
          <Card>
            <CardContent className="grid gap-3 md:grid-cols-5">
              <Field label="Sheet" className="md:col-span-2">
                <Select value={sheetName} onChange={(e) => setSheetName(e.target.value)} aria-label="Sheet">
                  {report.data.sheets.map((s) => <option key={s.name} value={s.name}>{s.name} ({s.max_row} dòng{s.issues.length ? `, ${s.issues.length} ô lỗi` : ''})</option>)}
                </Select>
              </Field>
              <Field label="Dòng tiêu đề"><Input value={headerRow} onChange={(e) => setHeaderRow(e.target.value)} inputMode="numeric" /></Field>
              <Field label="Dữ liệu từ dòng"><Input value={dataStartRow} onChange={(e) => setDataStartRow(e.target.value)} inputMode="numeric" /></Field>
              <Field label="Đến dòng (tùy chọn)"><Input value={dataEndRow} onChange={(e) => setDataEndRow(e.target.value)} inputMode="numeric" placeholder="hết sheet" /></Field>
              <label className="flex items-center gap-2 text-sm md:col-span-5">
                <input type="checkbox" checked={merge} onChange={(e) => setMerge(e.target.checked)} /> Gộp dòng mô tả kỹ thuật không có STT vào hạng mục phía trên
              </label>
              <p className="text-xs text-slate-500 md:col-span-5">{report.data.note}</p>
              {sheet?.warnings.map((w) => <p key={w} className="text-xs text-amber-700 md:col-span-5">⚠ {w}</p>)}
            </CardContent>
          </Card>
          {sheet && (
            <Card>
              <CardHeader><CardTitle>Mapping cột – sheet “{sheet.name}”</CardTitle><span className="text-xs text-slate-500">Vai trò được gợi ý tự động, cần kiểm tra</span></CardHeader>
              <Table>
                <thead><tr><Th>Cột</Th><Th>Tiêu đề trong file</Th><Th>Nhóm giá</Th><Th>Vai trò khi import</Th></tr></thead>
                <tbody>
                  {sheet.columns.map((c) => {
                    const role = mapping[c.column] ?? 'ignore';
                    const needsCheck = (c.suggested_role === 'unit_price' || c.suggested_role === 'amount') && (!c.price_type || c.price_type === 'original');
                    return (
                      <tr key={c.column}>
                        <Td className="font-mono">{c.column}</Td>
                        <Td>{c.header}</Td>
                        <Td>{c.group ?? '—'} {c.price_type_label && <div className="text-[11px] text-slate-500">{c.price_type_label}</div>}</Td>
                        <Td>
                          <Select
                            aria-label={`Vai trò cột ${c.column}`}
                            value={role}
                            onChange={(e) => setMapping((m) => ({ ...m, [c.column]: e.target.value as ImportColumnRole }))}
                            className={dupRoles.includes(role) ? 'border-red-500' : ''}
                          >
                            {Object.entries(IMPORT_COLUMN_ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          </Select>
                          {needsCheck && role === 'ignore' && <Badge tone="amber" className="mt-1">Chưa rõ loại giá – chọn nếu cần</Badge>}
                          {['market_unit_price', 'awarded_unit_price'].includes(role) && <div className="mt-1 text-[11px] text-amber-700">Chỉ lưu làm giá tham khảo, không phải giá vốn</div>}
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
              <div className="flex items-center justify-end gap-3 p-3">
                {dupRoles.length > 0 && <span className="text-xs text-red-600">Mỗi vai trò chỉ gán cho một cột.</span>}
                {!roles.includes('description') && <span className="text-xs text-red-600">Cần chọn cột Mô tả / Tên hạng mục.</span>}
                <Button variant="accent" disabled={create.isPending || dupRoles.length > 0 || !roles.includes('description')} onClick={() => create.mutate()}>
                  {create.isPending ? 'Đang đọc dữ liệu...' : 'Xem trước & kiểm tra lỗi'}
                </Button>
              </div>
              {create.error && <ErrorBox error={create.error} className="m-3" />}
            </Card>
          )}
        </>
      )}
    </div>
  );
}

export default function NewImportPage() {
  return <Suspense fallback={<Loading />}><Wizard /></Suspense>;
}
