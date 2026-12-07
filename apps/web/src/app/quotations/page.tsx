'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { QuotationListItem } from '@/lib/types';
import { formatDate, formatDateTime, formatVnd } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { QuotationStatusBadge } from '@/components/quotation-status';
import { Card } from '@/components/ui/card';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';

export default function QuotationsPage() {
  const q = useQuery({ queryKey: ['quotations'], queryFn: () => api<QuotationListItem[]>('/quotations') });
  return (
    <div>
      <PageHeader title="Báo giá khách hàng" description="Báo giá lập từ phiên bản dự toán đã duyệt nội bộ. Không chứa giá vốn, chi phí, lợi nhuận." />
      <Card>
        {q.isLoading && <Loading />}
        {q.error && <ErrorBox error={q.error} className="m-3" />}
        {q.data?.length === 0 && <Empty>Chưa có báo giá nào. Mở Dự toán của dự án → tab “Phiên bản & duyệt” → bấm “Tạo báo giá” trên phiên bản đã duyệt.</Empty>}
        {q.data && q.data.length > 0 && (
          <Table>
            <thead><tr><Th>Số báo giá</Th><Th>Dự án</Th><Th>Kính gửi</Th><Th>Ngày</Th><Th>Dự toán</Th><Th>Trạng thái</Th><Th className="text-right">Tổng thanh toán</Th><Th>Cập nhật</Th></tr></thead>
            <tbody>
              {q.data.map((x) => (
                <tr key={x.id}>
                  <Td><Link href={`/quotations/${x.id}`} className="font-mono font-medium text-navy hover:underline">{x.code}</Link><div className="text-xs text-slate-500">{x.title}</div></Td>
                  <Td><Link href={`/projects/${x.projectId}`} className="hover:underline">{x.project.code} – {x.project.name}</Link></Td>
                  <Td>{x.recipientName ?? <span className="text-xs text-amber-700">Chưa nhập</span>}</Td>
                  <Td className="text-xs">{formatDate(x.quoteDate)}</Td>
                  <Td className="text-xs">R{x.estimateRevisionNo}</Td>
                  <Td><QuotationStatusBadge status={x.status} revisionNo={x.currentRevisionNo} /></Td>
                  <Td className="num text-right">{formatVnd(x.totalPayment)}</Td>
                  <Td className="text-xs">{formatDateTime(x.updatedAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
