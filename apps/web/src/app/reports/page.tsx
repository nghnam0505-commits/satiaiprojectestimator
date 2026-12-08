'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EXPORT_DOC_TYPES } from '@sati/shared-types';
import { api, qs } from '@/lib/api';
import type { ExportDocType, ExportLog } from '@/lib/types';
import { formatBytes, formatDateTime, formatVnd } from '@/lib/format';
import { downloadExport } from '@/components/export-buttons';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';

/** Lịch sử file đã xuất, tách riêng tài liệu nội bộ (có giá vốn) và tài liệu gửi khách hàng. */
export default function ReportsPage() {
  const [docType, setDocType] = useState<'' | ExportDocType>('');
  const q = useQuery({ queryKey: ['exports', docType], queryFn: () => api<ExportLog[]>(`/exports${qs({ docType })}`) });
  const internal = q.data?.filter((l) => l.isConfidential) ?? [];
  const customer = q.data?.filter((l) => !l.isConfidential) ?? [];
  return (
    <div className="space-y-4">
      <PageHeader
        title="Báo cáo & file đã xuất"
        description="Mỗi lần xuất tạo một file mới và được ghi nhật ký (không ghi đè, không xóa). Xuất BOQ tại trang BOQ, dự toán nội bộ tại tab Phiên bản & duyệt, báo giá tại trang báo giá, thuyết minh kỹ thuật và kế hoạch thi công tại trang Phương án thiết kế của dự án."
        actions={
          <Select aria-label="Loại tài liệu" value={docType} onChange={(e) => setDocType(e.target.value as '' | ExportDocType)} className="w-56">
            <option value="">Tất cả loại tài liệu</option>
            {Object.entries(EXPORT_DOC_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        }
      />
      {q.isLoading && <Loading />}
      {q.error && <ErrorBox error={q.error} />}
      {q.data && (
        <>
          <LogTable title="Tài liệu nội bộ (có giá vốn / lợi nhuận – KHÔNG gửi khách hàng)" tone="red" rows={internal} testId="internal-exports" />
          <LogTable title="Tài liệu gửi khách hàng (không có giá vốn)" tone="green" rows={customer} testId="customer-exports" />
        </>
      )}
    </div>
  );
}

function LogTable({ title, tone, rows, testId }: { title: string; tone: 'red' | 'green'; rows: ExportLog[]; testId: string }) {
  return (
    <Card data-testid={testId}>
      <CardHeader><CardTitle>{title}</CardTitle><Badge tone={tone}>{rows.length} file</Badge></CardHeader>
      {rows.length === 0 ? <Empty>Chưa có file nào.</Empty> : (
        <Table>
          <thead><tr><Th>Thời gian</Th><Th>Dự án</Th><Th>Loại</Th><Th>Định dạng</Th><Th>Tên file</Th><Th className="text-right">Tổng tiền</Th><Th className="text-right">Dung lượng</Th><Th /></tr></thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.id}>
                <Td className="text-xs">{formatDateTime(l.createdAt)}</Td>
                <Td className="text-xs">{l.project ? <Link href={`/projects/${l.project.id}`} className="hover:underline">{l.project.code}</Link> : '—'}</Td>
                <Td className="text-xs">{EXPORT_DOC_TYPES[l.docType]}{l.refRevisionNo ? ` · ${l.docType === 'QUOTATION' ? 'L' : 'R'}${l.refRevisionNo}` : ''}{l.isDraft && <Badge tone="amber" className="ml-1">Nháp</Badge>}</Td>
                <Td><Badge>{l.format}</Badge></Td>
                <Td className="max-w-xs truncate font-mono text-xs" title={`SHA-256: ${l.sha256}`}>{l.fileName}</Td>
                <Td className="num text-right">{l.totals?.totalPayment ? formatVnd(l.totals.totalPayment) : l.totals?.boqTotal ? `${formatVnd(l.totals.boqTotal)} (giá vốn)` : '—'}</Td>
                <Td className="num text-right text-xs">{formatBytes(l.sizeBytes)}</Td>
                <Td><button className="text-xs text-accent hover:underline" onClick={() => downloadExport(l)}>Tải về</button></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
