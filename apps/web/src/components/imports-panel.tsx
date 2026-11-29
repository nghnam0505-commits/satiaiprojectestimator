'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { ImportBatch } from '@/lib/types';
import { formatDateTime } from '@/lib/format';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';

const STATUS = { DRAFT: ['Nháp', 'amber'], CONFIRMED: ['Đã xác nhận', 'green'], CANCELLED: ['Đã hủy', 'slate'] } as const;

export function ImportsPanel({ projectId }: { projectId: string }) {
  const q = useQuery({ queryKey: ['imports', projectId], queryFn: () => api<ImportBatch[]>(`/imports?projectId=${projectId}`) });
  return (
    <Card>
      <CardHeader><CardTitle>Lịch sử import Excel</CardTitle><span className="text-xs text-slate-500">Bấm “Import” trên file .xlsx ở mục Hồ sơ để bắt đầu</span></CardHeader>
      {q.isLoading && <Loading />}
      {q.error && <ErrorBox error={q.error} className="m-3" />}
      {q.data?.length === 0 && <Empty>Chưa có lần import nào.</Empty>}
      {q.data && q.data.length > 0 && (
        <Table className="text-xs">
          <thead><tr><Th>Thời gian</Th><Th>File / sheet</Th><Th>Hạng mục</Th><Th>Kết quả</Th><Th>Trạng thái</Th></tr></thead>
          <tbody>
            {q.data.map((b) => (
              <tr key={b.id}>
                <Td>{formatDateTime(b.createdAt)}</Td>
                <Td><Link href={`/imports/${b.id}`} className="text-navy hover:underline">{b.fileName}</Link> · “{b.sheetName}”</Td>
                <Td className="num">{b.summary.items} ({b.summary.rowsWithErrors} lỗi)</Td>
                <Td>{b.summary.result ? `+${b.summary.result.created} mới, ${b.summary.result.linked} liên kết, ${b.summary.result.quotes} báo giá` : '—'}</Td>
                <Td><Badge tone={STATUS[b.status][1]}>{STATUS[b.status][0]}</Badge></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
