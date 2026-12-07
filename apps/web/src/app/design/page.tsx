'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import type { ProjectStatus } from '@sati/shared-types';
import { api } from '@/lib/api';
import type { Paged, Project } from '@/lib/types';
import { PageHeader } from '@/components/page-header';
import { Card } from '@/components/ui/card';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { StatusBadge } from '@/components/status-badge';

/** Phương án thiết kế (Module 05) – quản lý theo dự án. */
export default function DesignIndexPage() {
  const q = useQuery({ queryKey: ['projects', 'design-index'], queryFn: () => api<Paged<Project>>('/projects?pageSize=200') });
  return (
    <div>
      <PageHeader title="Phương án thiết kế" description="Phương án theo bộ môn (nội thất, điện, mạng, M&E/ELV…): AI soạn nháp khi bạn bấm → người dùng sửa → người có thẩm quyền duyệt → chuyển sang BOQ. Chọn dự án để mở." />
      <Card>
        {q.isLoading && <Loading />}
        {q.error && <ErrorBox error={q.error} className="m-3" />}
        {q.data?.items.length === 0 && <Empty>Chưa có dự án. <Link href="/projects/new" className="text-accent hover:underline">Tạo dự án</Link></Empty>}
        {q.data && q.data.items.length > 0 && (
          <Table>
            <thead><tr><Th>Dự án</Th><Th>Trạng thái</Th><Th /></tr></thead>
            <tbody>
              {q.data.items.map((p) => (
                <tr key={p.id}>
                  <Td><Link href={`/projects/${p.id}/design`} className="font-medium text-navy hover:underline">{p.code} – {p.name}</Link></Td>
                  <Td><StatusBadge status={p.status as ProjectStatus} /></Td>
                  <Td className="text-right"><Link href={`/projects/${p.id}/design`} className="text-xs text-accent hover:underline">Mở phương án →</Link></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
