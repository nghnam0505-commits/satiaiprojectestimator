'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Dialog } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Table, Td, Th } from '@/components/ui/table';
import { ErrorBox, Loading } from '@/components/ui/states';

interface Column { column: string; header: string; group: string | null; suggested_role: string | null; price_type: string | null; price_type_label: string | null; confidence: number }
interface Issue { cell: string; kind: string; formula: string | null; cached_value: unknown; message: string }
interface Sheet {
  name: string; dimensions: string; header_row: number | null; group_header_row: number | null; columns: Column[]; item_rows: number;
  continuation_rows: number; total_rows: { row: number; text: string }[]; formula_cells: number; issues: Issue[]; warnings: string[];
}
interface Report { fileName: string; sheetCount: number; distinctHeaderLayouts: number; note: string; extractionMethod: string; sheets: Sheet[] }

const ROLE_LABEL: Record<string, string> = {
  line_no: 'STT', description: 'Mô tả', origin: 'Xuất xứ', unit: 'Đơn vị', quantity: 'Số lượng', unit_price: 'Đơn giá',
  amount: 'Thành tiền', brand: 'Thương hiệu', model: 'Model', note: 'Ghi chú/Tham chiếu',
};
const PRICE_TONE: Record<string, 'green' | 'blue' | 'amber' | 'red' | 'slate'> = { purchase: 'green', selling: 'blue', market: 'amber', awarded_bid: 'amber', original: 'red' };

/** Xem cấu trúc file Excel (chỉ đọc). Đây là bước chuẩn bị cho chức năng IMPORT SATIGROUP ESTIMATE (Sprint 2). */
export function ExcelStructureDialog({ projectId, documentId, versionNo, onClose }: { projectId: string; documentId: string; versionNo: number; onClose: () => void }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['excel-structure', documentId, versionNo],
    queryFn: () => api<Report>(`/projects/${projectId}/documents/${documentId}/versions/${versionNo}/excel-structure`),
  });
  return (
    <Dialog open onClose={onClose} title="Cấu trúc file Excel" className="max-w-5xl">
      {isLoading && <Loading text="Đang phân tích file..." />}
      {error && <ErrorBox error={error} />}
      {data && (
        <div className="space-y-5 text-sm">
          <div className="rounded-md bg-slate-50 p-3 text-xs text-slate-600">
            <b>{data.fileName}</b> · {data.sheetCount} sheet · {data.note}<br />
            Phương pháp: {data.extractionMethod}. Vai trò cột và loại giá chỉ là <b>gợi ý</b>, cần xác nhận khi import (Sprint 2).
          </div>
          {data.sheets.map((s) => (
            <div key={s.name} className="rounded-md border border-slate-200">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
                <span className="font-semibold text-navy">Sheet “{s.name}”</span>
                <span className="text-xs text-slate-500">Vùng {s.dimensions} · Tiêu đề dòng {s.header_row ?? '?'}{s.group_header_row ? ` (nhóm giá dòng ${s.group_header_row})` : ''} · {s.item_rows} dòng có STT · {s.continuation_rows} dòng mô tả bổ sung · {s.formula_cells} công thức</span>
                {s.issues.length > 0 && <Badge tone="red">{s.issues.length} ô lỗi</Badge>}
              </div>
              <div className="p-3">
                {s.warnings.map((w) => <p key={w} className="mb-1 text-xs text-amber-700">⚠ {w}</p>)}
                <Table className="mt-2 text-xs">
                  <thead><tr><Th>Cột</Th><Th>Tiêu đề</Th><Th>Nhóm</Th><Th>Gợi ý vai trò</Th><Th>Loại giá</Th></tr></thead>
                  <tbody>
                    {s.columns.map((c) => (
                      <tr key={c.column}>
                        <Td className="font-mono">{c.column}</Td>
                        <Td>{c.header}</Td>
                        <Td>{c.group ?? '—'}</Td>
                        <Td>{c.suggested_role ? ROLE_LABEL[c.suggested_role] ?? c.suggested_role : <span className="text-slate-400">Chưa nhận diện</span>}</Td>
                        <Td>{c.price_type ? <Badge tone={PRICE_TONE[c.price_type] ?? 'slate'}>{c.price_type_label}</Badge> : c.price_type_label ?? '—'}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                {s.issues.length > 0 && (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-medium text-red-700">Danh sách ô lỗi công thức</summary>
                    <ul className="mt-1 space-y-0.5 text-xs">
                      {s.issues.map((i) => <li key={i.cell}><span className="font-mono">{i.cell}</span>: {i.message}{i.formula ? ` – ${i.formula}` : ''}</li>)}
                    </ul>
                  </details>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
