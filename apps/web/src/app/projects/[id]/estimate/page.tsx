'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { formatVnd } from '@/lib/format';
import type { Estimate } from '@/lib/types';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ErrorBox, Loading } from '@/components/ui/states';
import {
  CostsPanel, CustomerPanel, LinesPanel, MarginRulesPanel, pct, ProfitPanel, RevisionsPanel, SettingsPanel, TaxRulesPanel, WarningsList,
} from '@/components/estimate-panels';
import { cn } from '@/lib/utils';

const TABS = [
  ['config', 'Cấu hình margin & VAT'],
  ['costs', 'Chi phí'],
  ['lines', 'Chi tiết dòng'],
  ['profit', 'Báo cáo lợi nhuận'],
  ['customer', 'Bản khách hàng'],
  ['revisions', 'Phiên bản & duyệt'],
] as const;
type Tab = (typeof TABS)[number][0];

export default function EstimatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = use(params);
  const qc = useQueryClient();
  const key = ['estimate', projectId];
  const q = useQuery({
    queryKey: key,
    queryFn: () => api<Estimate>(`/projects/${projectId}/estimate`),
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2,
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ['estimate-customer', projectId] });
  };
  const create = useMutation({ mutationFn: () => api(`/projects/${projectId}/estimate`, { method: 'POST', json: {} }), onSuccess: refresh });

  if (q.isLoading) return <Loading />;
  if (q.error instanceof ApiError && q.error.status === 404) {
    return (
      <div>
        <PageHeader title="Dự toán nội bộ" />
        <Card><CardContent className="space-y-3 text-center">
          <p className="text-sm text-slate-600">Dự án chưa có dự toán. Dự toán được lập từ bảng BOQ của dự án.</p>
          {create.error && <ErrorBox error={create.error} />}
          <Button onClick={() => create.mutate()} disabled={create.isPending}>Tạo dự toán</Button>
          <p className="space-x-3 text-xs">
            <Link href={`/projects/${projectId}/boq`} className="text-accent hover:underline">Bóc tách BOQ</Link>
            <Link href={`/projects/${projectId}`} className="text-accent hover:underline">← Về dự án</Link>
          </p>
        </CardContent></Card>
      </div>
    );
  }
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return null;
  return <EstimateView e={q.data} refresh={refresh} />;
}

function EstimateView({ e, refresh }: { e: Estimate; refresh: () => void }) {
  const [tab, setTab] = useState<Tab>('config');
  const r = e.result;
  const lowMargin = r.actualMargin !== null && r.targetMargin !== null && Number(r.actualMargin) + 0.0005 < Number(r.targetMargin);
  return (
    <div className="space-y-4">
      <div>
        <Link href={`/projects/${e.projectId}`} className="text-xs text-accent hover:underline">← {e.project.code} – {e.project.name}</Link>
        <PageHeader
          title="Dự toán nội bộ"
          description="Giá thành = trực tiếp + gián tiếp + dự phòng; Giá bán = Giá thành / (1 − Margin). Tính bằng số thập phân chính xác ở backend."
          actions={
            <div className="flex items-center gap-2">
              <Badge tone="navy"><Lock className="mr-1 h-3 w-3" /> Bảo mật nội bộ</Badge>
              {e.status === 'INTERNAL_APPROVED' ? <Badge tone="green">Đã duyệt nội bộ R{e.approvedRevisionNo}</Badge> : <Badge tone="amber">Nháp</Badge>}
              {e.currentRevisionNo > 0 && <Badge>R{e.currentRevisionNo}</Badge>}
              <Link href={`/projects/${e.projectId}/boq`}><Button size="sm" variant="outline">BOQ</Button></Link>
            </div>
          }
        />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8" data-testid="estimate-summary">
        <Stat label="Tổng giá thành" value={formatVnd(r.totalCost)} />
        <Stat label="Giá bán trước CK" value={formatVnd(r.sellBeforeDiscount)} />
        <Stat label="Chiết khấu" value={formatVnd(r.discountTotal)} />
        <Stat label="Giá bán (chưa VAT)" value={formatVnd(r.sellingPrice)} strong />
        <Stat label="Lợi nhuận" value={formatVnd(r.profit)} danger={r.profit.startsWith('-')} />
        <Stat label="Margin thực tế / mục tiêu" value={`${pct(r.actualMargin)} / ${pct(r.targetMargin)}`} danger={lowMargin} />
        <Stat label={`VAT${r.vatComplete ? '' : ' (chưa đủ)'}`} value={formatVnd(r.vatTotal)} />
        <Stat label="Tổng thanh toán" value={formatVnd(r.totalPayment)} sub={e.budget.budgetVnd ? `Ngân sách ${formatVnd(e.budget.budgetVnd)}` : 'Chưa nhập ngân sách'} danger={e.budget.overBudget} />
      </div>
      <WarningsList e={e} />

      <div className="flex flex-wrap gap-1 border-b border-slate-200" role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn('-mb-px border-b-2 px-3 py-2 text-sm', tab === k ? 'border-accent font-medium text-navy' : 'border-transparent text-slate-500 hover:text-navy')}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'config' && (
        <div className="space-y-4">
          <SettingsPanel e={e} onSaved={refresh} />
          <div className="grid gap-4 xl:grid-cols-2">
            <MarginRulesPanel e={e} onSaved={refresh} />
            <TaxRulesPanel e={e} onSaved={refresh} />
          </div>
        </div>
      )}
      {tab === 'costs' && <CostsPanel e={e} onSaved={refresh} />}
      {tab === 'lines' && <LinesPanel e={e} onSaved={refresh} />}
      {tab === 'profit' && <ProfitPanel e={e} />}
      {tab === 'customer' && <CustomerPanel projectId={e.projectId} version={e.version} />}
      {tab === 'revisions' && <RevisionsPanel e={e} onSaved={refresh} />}
    </div>
  );
}

function Stat({ label, value, sub, strong, danger }: { label: string; value: string; sub?: string; strong?: boolean; danger?: boolean }) {
  return (
    <Card className={cn(danger && 'border-red-300 bg-red-50/50')}>
      <CardContent className="p-3">
        <div className="text-[11px] text-slate-500">{label}</div>
        <div className={cn('num mt-0.5 whitespace-nowrap text-[13px] font-semibold', strong ? 'text-navy' : 'text-slate-800', danger && 'text-red-700')}>{value}</div>
        {sub && <div className="mt-0.5 text-[10px] text-slate-400">{sub}</div>}
      </CardContent>
    </Card>
  );
}
