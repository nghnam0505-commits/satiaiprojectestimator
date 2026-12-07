'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { EstimateListItem } from '@/lib/types';
import { formatVnd } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { pct } from '@/components/estimate-panels';
import { cn } from '@/lib/utils';

/** Phân tích lợi nhuận (nội bộ): so sánh margin thực tế với mục tiêu giữa các dự án. Chi tiết theo bộ môn/nhóm/NCC ở trang dự toán. */
export default function ProfitPage() {
  const q = useQuery({ queryKey: ['estimates'], queryFn: () => api<EstimateListItem[]>('/estimates') });
  const rows = (q.data ?? []).filter((e) => !e.error);
  const below = rows.filter((e) => e.marginGap !== null && e.marginGap !== undefined && Number(e.marginGap) > 0.0005);
  return (
    <div className="space-y-4">
      <PageHeader title="Phân tích lợi nhuận" description="Báo cáo nội bộ – có giá vốn và lợi nhuận, không dùng cho khách hàng." />
      {q.isLoading && <Loading />}
      {q.error && <ErrorBox error={q.error} />}
      {q.data && (
        <>
          <Card>
            <CardHeader><CardTitle>Dự án có margin thực tế thấp hơn mục tiêu</CardTitle><Badge tone={below.length ? 'red' : 'green'}>{below.length}</Badge></CardHeader>
            <CardContent className="space-y-1 text-sm">
              {below.length === 0 ? <p className="text-slate-500">Không có.</p> : below.map((e) => (
                <Link key={e.id} href={`/projects/${e.projectId}/estimate`} className="block text-red-700 hover:underline">
                  {e.project.code} – {e.project.name}: {pct(e.actualMargin)} so với mục tiêu {pct(e.targetMargin)}
                </Link>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Lợi nhuận theo dự án</CardTitle><span className="text-xs text-slate-500">Mở dự án để xem theo bộ môn, nhóm, loại chi phí, nhà cung cấp</span></CardHeader>
            {rows.length === 0 ? <Empty>Chưa có dự toán nào.</Empty> : (
              <Table>
                <thead><tr><Th>Dự án</Th><Th className="text-right">Giá thành</Th><Th className="text-right">Giá bán</Th><Th className="text-right">Lợi nhuận</Th><Th className="text-right">Margin TT</Th><Th className="text-right">Mục tiêu</Th><Th className="text-right">So với mục tiêu</Th></tr></thead>
                <tbody>
                  {rows.map((e) => {
                    const low = e.marginGap !== null && e.marginGap !== undefined && Number(e.marginGap) > 0.0005;
                    return (
                      <tr key={e.id}>
                        <Td><Link href={`/projects/${e.projectId}/estimate`} className="font-medium text-navy hover:underline">{e.project.code} – {e.project.name}</Link></Td>
                        <Td className="num text-right">{formatVnd(e.totalCost)}</Td>
                        <Td className="num text-right">{formatVnd(e.sellingPrice)}</Td>
                        <Td className={cn('num text-right', e.profit?.startsWith('-') && 'text-red-600')}>{formatVnd(e.profit)}</Td>
                        <Td className={cn('num text-right', low && 'font-semibold text-red-600')}>{pct(e.actualMargin)}</Td>
                        <Td className="num text-right">{pct(e.targetMargin)}</Td>
                        <Td className={cn('num text-right', low && 'text-red-600')}>{e.marginGap ? (low ? `thiếu ${pct(e.marginGap)}` : 'đạt') : '—'}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
