'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Info } from 'lucide-react';
import { PROJECT_STATUS_LABELS } from '@sati/shared-types';
import { api, qs } from '@/lib/api';
import type { Dashboard } from '@/lib/types';
import { formatDateTime, formatVnd, rateToPercent } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { ProjectFilters, type ProjectFilter } from '@/components/project-filters';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorBox, Loading, Empty } from '@/components/ui/states';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs text-slate-500">{label}</div>
        <div className="num mt-1 text-2xl font-semibold text-navy">{value}</div>
        {sub && <div className="mt-1 text-xs text-slate-400">{sub}</div>}
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const [filter, setFilter] = useState<ProjectFilter>({});
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', filter],
    queryFn: () => api<Dashboard>(`/dashboard${qs({ ...filter })}`),
  });

  return (
    <div>
      <PageHeader
        title="Tổng quan"
        description="Tình hình dự án và dự toán của SatiGroup"
        actions={<Link href="/projects/new"><Button variant="accent">+ Tạo dự án</Button></Link>}
      />
      <Card className="mb-5">
        <CardContent className="p-3">
          <ProjectFilters value={filter} onChange={setFilter} showSearch={false} />
        </CardContent>
      </Card>
      {isLoading && <Loading />}
      {error && <ErrorBox error={error} />}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Stat label="Tổng số dự án" value={data.projects.total} />
            <Stat label="Đang thực hiện" value={data.projects.active} />
            <Stat label="Đang lập dự toán" value={data.projects.estimating} />
            <Stat label="Chờ duyệt" value={data.projects.pendingApproval} />
            <Stat label="Đã gửi báo giá" value={data.projects.submitted} />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Stat label="Tổng ngân sách dự kiến" value={formatVnd(data.budget.totalBudgetVnd)} sub={`${data.budget.projectsWithBudget} dự án có nhập ngân sách`} />
            <Stat label="Tổng giá trị dự toán" value={formatVnd(data.finance.totalEstimateValue)} sub="Giá bán sau chiết khấu, chưa VAT" />
            <Stat label="Tổng giá thành" value={formatVnd(data.finance.totalCost)} sub="Trực tiếp + gián tiếp + dự phòng" />
            <Stat label="Lợi nhuận dự kiến" value={formatVnd(data.finance.totalExpectedProfit)} />
            <Stat label="Biên lợi nhuận bình quân" value={data.finance.averageMargin === null ? '—' : `${rateToPercent(data.finance.averageMargin)}%`} sub="Lợi nhuận / giá trị dự toán" />
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
            <Info className="h-3.5 w-3.5" /> {data.finance.reason}
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Dự án cập nhật gần đây</CardTitle>
                <Link href="/projects" className="text-xs text-accent hover:underline">Xem tất cả</Link>
              </CardHeader>
              {data.recentProjects.length === 0 ? (
                <Empty>Chưa có dự án nào. <Link href="/projects/new" className="text-accent hover:underline">Tạo dự án đầu tiên</Link></Empty>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.recentProjects.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                      <div className="min-w-0">
                        <Link href={`/projects/${p.id}`} className="font-medium text-navy hover:underline">{p.name}</Link>
                        <div className="text-xs text-slate-500">{p.code} · {p.customer?.name ?? 'Chưa gán khách hàng'} · {formatDateTime(p.updatedAt)}</div>
                      </div>
                      <StatusBadge status={p.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <div className="space-y-4">
              <Card>
                <CardHeader><CardTitle>Theo trạng thái</CardTitle></CardHeader>
                <CardContent className="space-y-1.5 text-sm">
                  {data.byStatus.length === 0 && <p className="text-slate-500">Chưa có dữ liệu</p>}
                  {data.byStatus.map((s) => (
                    <div key={s.status} className="flex justify-between">
                      <span>{PROJECT_STATUS_LABELS[s.status]}</span>
                      <span className="num font-medium">{s.count}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle>Cảnh báo</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm text-slate-600">
                  <div className="flex gap-2">
                    <AlertTriangle className={`h-4 w-4 ${data.alerts.overBudgetProjects ? 'text-red-500' : 'text-slate-400'}`} />
                    {data.alerts.overBudgetProjects === null ? 'Dự án vượt ngân sách: chưa có dữ liệu' : <span>Dự án vượt ngân sách: <b className="num">{data.alerts.overBudgetProjects}</b></span>}
                  </div>
                  {data.alerts.overBudgetList?.map((o) => (
                    <Link key={o.id} href={`/projects/${o.id}/estimate`} className="block pl-6 text-xs text-red-700 hover:underline">
                      {o.code} – {o.name}: {formatVnd(o.totalPayment)} / ngân sách {formatVnd(o.budgetVnd)} (R{o.revisionNo})
                    </Link>
                  ))}
                  <div className="flex gap-2">
                    <AlertTriangle className={`h-4 w-4 ${data.alerts.materialsWithoutPrice ? 'text-amber-500' : 'text-slate-400'}`} />
                    {data.alerts.materialsWithoutPrice === null ? 'Vật tư chưa có giá: chưa có dữ liệu' : (
                      <Link href="/materials?priceStatus=MISSING" className="hover:underline">
                        Vật tư chưa có giá: <b className="num">{data.alerts.materialsWithoutPrice}</b> / {data.alerts.materialsTotal ?? 0} vật tư
                      </Link>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">{data.alerts.reason}</p>
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
