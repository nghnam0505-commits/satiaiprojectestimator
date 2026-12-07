'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { ProjectStatus } from '@sati/shared-types';
import type { BoqSheetListItem } from '@/lib/types';
import { formatDateTime, formatVnd } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { Card } from '@/components/ui/card';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { StatusBadge } from '@/components/status-badge';

export default function BoqListPage() {
  const q = useQuery({ queryKey: ['boq-sheets'], queryFn: () => api<BoqSheetListItem[]>('/boq') });
  return (
    <div>
      <PageHeader title="Bóc tách BOQ" description="Bảng khối lượng và giá vốn nội bộ của từng dự án. Mở dự án để tạo BOQ mới." />
      <Card>
        {q.isLoading && <Loading />}
        {q.error && <ErrorBox error={q.error} className="m-3" />}
        {q.data?.length === 0 && <Empty>Chưa có BOQ nào. Vào <Link href="/projects" className="text-accent hover:underline">Quản lý dự án</Link>, mở dự án và bấm “Bóc tách BOQ”.</Empty>}
        {q.data && q.data.length > 0 && (
          <Table>
            <thead><tr><Th>Dự án</Th><Th>Trạng thái dự án</Th><Th>Số dòng</Th><Th className="text-right">Tổng giá vốn</Th><Th>Phiên bản</Th><Th>Cập nhật</Th></tr></thead>
            <tbody>
              {q.data.map((s) => (
                <tr key={s.id}>
                  <Td><Link href={`/projects/${s.projectId}/boq`} className="font-medium text-navy hover:underline">{s.project.code} – {s.project.name}</Link></Td>
                  <Td><StatusBadge status={s.project.status as ProjectStatus} /></Td>
                  <Td>{s._count.items}</Td>
                  <Td className="num text-right">{formatVnd(s.totalCost)}</Td>
                  <Td>{s.currentRevisionNo ? `R${s.currentRevisionNo}` : '—'}</Td>
                  <Td>{formatDateTime(s.updatedAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
