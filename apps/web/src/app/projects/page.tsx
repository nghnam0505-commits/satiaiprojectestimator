'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, qs } from '@/lib/api';
import type { Paged, Project } from '@/lib/types';
import { formatDate, formatVnd } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { ProjectFilters, type ProjectFilter } from '@/components/project-filters';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { StatusBadge } from '@/components/status-badge';

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function ProjectsPage() {
  const [filter, setFilter] = useState<ProjectFilter>({});
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(1);
  const debounced = useDebounced(filter);
  useEffect(() => setPage(1), [debounced, includeArchived]);

  const { data, isLoading, error, isFetching } = useQuery({
    queryKey: ['projects', debounced, includeArchived, page],
    queryFn: () => api<Paged<Project>>(`/projects${qs({ ...debounced, includeArchived, page, pageSize: 20 })}`),
    placeholderData: keepPreviousData,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div>
      <PageHeader
        title="Quản lý dự án"
        description="Danh sách dự án, tìm kiếm và lọc"
        actions={<Link href="/projects/new"><Button variant="accent">+ Tạo dự án</Button></Link>}
      />
      <Card className="mb-4 p-3">
        <ProjectFilters value={filter} onChange={setFilter} />
        <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} /> Hiển thị cả dự án đã lưu trữ
        </label>
      </Card>
      <Card>
        {isLoading && <Loading />}
        {error && <ErrorBox error={error} className="m-4" />}
        {data && data.items.length === 0 && (
          <Empty>Không có dự án phù hợp. <Link href="/projects/new" className="text-accent hover:underline">Tạo dự án mới</Link></Empty>
        )}
        {data && data.items.length > 0 && (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Mã dự án</Th><Th>Tên dự án</Th><Th>Khách hàng</Th><Th>Địa điểm</Th><Th>Người phụ trách</Th>
                  <Th className="text-right">Ngân sách dự kiến</Th><Th>Bắt đầu</Th><Th>Hồ sơ</Th><Th>Trạng thái</Th>
                </tr>
              </thead>
              <tbody className={isFetching ? 'opacity-60' : ''}>
                {data.items.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <Td className="whitespace-nowrap font-mono text-xs">{p.code}</Td>
                    <Td><Link href={`/projects/${p.id}`} className="font-medium text-navy hover:underline">{p.name}</Link></Td>
                    <Td>{p.customer?.name ?? <span className="text-slate-400">—</span>}</Td>
                    <Td>{p.location ?? '—'}</Td>
                    <Td>{p.managerName ?? '—'}</Td>
                    <Td className="num whitespace-nowrap text-right">{formatVnd(p.budgetVnd)}</Td>
                    <Td className="whitespace-nowrap">{formatDate(p.startDate)}</Td>
                    <Td className="num text-center">{p._count?.documents ?? 0}</Td>
                    <Td><StatusBadge status={p.status} /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="flex items-center justify-between px-4 py-3 text-xs text-slate-500">
              <span>Tổng {data.total} dự án</span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</Button>
                <span>Trang {page}/{pages}</span>
                <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Sau</Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
