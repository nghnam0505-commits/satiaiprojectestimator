'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { EstimateListItem } from '@/lib/types';
import { formatDateTime, formatVnd } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { pct } from '@/components/estimate-panels';

export default function EstimatesPage() {
  const q = useQuery({ queryKey: ['estimates'], queryFn: () => api<EstimateListItem[]>('/estimates') });
  return (
    <div>
      <PageHeader title="Dự toán" description="Dự toán nội bộ của từng dự án (số liệu hiện tại, tính lại từ BOQ và cấu hình). Mở dự án để tạo dự toán mới." />
      <Card>
        {q.isLoading && <Loading />}
        {q.error && <ErrorBox error={q.error} className="m-3" />}
        {q.data?.length === 0 && <Empty>Chưa có dự toán nào. Lập BOQ cho dự án, sau đó bấm “Dự toán” trên trang dự án.</Empty>}
        {q.data && q.data.length > 0 && (
          <Table>
            <thead><tr><Th>Dự án</Th><Th>Trạng thái</Th><Th className="text-right">Giá thành</Th><Th className="text-right">Giá bán (chưa VAT)</Th><Th className="text-right">Lợi nhuận</Th><Th className="text-right">Margin TT / mục tiêu</Th><Th className="text-right">Tổng thanh toán</Th><Th>Cảnh báo</Th><Th>Cập nhật</Th></tr></thead>
            <tbody>
              {q.data.map((e) => (
                <tr key={e.id}>
                  <Td><Link href={`/projects/${e.projectId}/estimate`} className="font-medium text-navy hover:underline">{e.project.code} – {e.project.name}</Link></Td>
                  <Td>{e.status === 'INTERNAL_APPROVED' ? <Badge tone="green">Đã duyệt R{e.approvedRevisionNo}</Badge> : <Badge tone="amber">Nháp{e.currentRevisionNo ? ` · R${e.currentRevisionNo}` : ''}</Badge>}</Td>
                  {e.error ? <Td colSpan={6} className="text-xs text-red-600">Không tính được: {e.error}</Td> : (
                    <>
                      <Td className="num text-right">{formatVnd(e.totalCost)}</Td>
                      <Td className="num text-right">{formatVnd(e.sellingPrice)}</Td>
                      <Td className="num text-right">{formatVnd(e.profit)}</Td>
                      <Td className="num text-right">{pct(e.actualMargin)} / {pct(e.targetMargin)}</Td>
                      <Td className="num text-right">{formatVnd(e.totalPayment)}{e.overBudget && <div><Badge tone="red">Vượt ngân sách</Badge></div>}</Td>
                      <Td>{e.warnings ? <Badge tone="amber">{e.warnings}</Badge> : '—'}</Td>
                    </>
                  )}
                  <Td className="text-xs">{formatDateTime(e.updatedAt ?? null)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
