'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Paged, Project } from '@/lib/types';
import { PageHeader } from '@/components/page-header';
import { Card } from '@/components/ui/card';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { StatusBadge } from '@/components/status-badge';

/** Hồ sơ được quản lý theo từng dự án – trang này liệt kê dự án và số lượng hồ sơ để truy cập nhanh. */
export default function DocumentsIndexPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ['projects', 'documents-index'], queryFn: () => api<Paged<Project>>('/projects?pageSize=200') });
  return (
    <div>
      <PageHeader title="Hồ sơ và bản vẽ" description="Tài liệu được quản lý theo từng dự án. Chọn dự án để xem, tải lên hoặc quản lý phiên bản." />
      <Card>
        {isLoading && <Loading />}
        {error && <ErrorBox error={error} className="m-3" />}
        {data?.items.length === 0 && <Empty>Chưa có dự án.</Empty>}
        {data && data.items.length > 0 && (
          <Table>
            <thead><tr><Th>Mã dự án</Th><Th>Tên dự án</Th><Th>Khách hàng</Th><Th className="text-center">Số tài liệu</Th><Th>Trạng thái</Th></tr></thead>
            <tbody>
              {data.items.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <Td className="font-mono text-xs">{p.code}</Td>
                  <Td><Link href={`/projects/${p.id}`} className="font-medium text-navy hover:underline">{p.name}</Link></Td>
                  <Td>{p.customer?.name ?? '—'}</Td>
                  <Td className="num text-center">{p._count?.documents ?? 0}</Td>
                  <Td><StatusBadge status={p.status} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <p className="mt-3 text-xs text-slate-500">
        Giới hạn hiện tại: hệ thống lưu trữ và quản lý phiên bản mọi định dạng cho phép; phân tích nội dung mới hỗ trợ cấu trúc file Excel (.xlsx).
        Đọc PDF, hình ảnh và DXF/DWG sẽ được triển khai ở Sprint 6–7.
      </p>
    </div>
  );
}
