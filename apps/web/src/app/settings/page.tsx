'use client';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react';
import { api, API_URL } from '@/lib/api';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorBox, Loading } from '@/components/ui/states';
import { TaxRatesCard } from '@/components/tax-rates-card';
import { CompanyCard } from '@/components/company-card';

interface Health { status: string; time: string; checks: Record<string, { ok: boolean; detail?: string }> }
const LABEL: Record<string, string> = { database: 'Cơ sở dữ liệu PostgreSQL', storage: 'Thư mục lưu trữ file', documentProcessor: 'Dịch vụ xử lý tài liệu (Python)' };

export default function SettingsPage() {
  const { data, isLoading, error, refetch, isFetching } = useQuery({ queryKey: ['health'], queryFn: () => api<Health>('/health') });
  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader title="Cài đặt hệ thống" description="Tình trạng hệ thống, thông tin doanh nghiệp in trên file xuất, thuế suất VAT. Sao lưu dữ liệu ở mục “Sao lưu dữ liệu”." />
      <Card>
        <CardHeader><CardTitle>Kiểm tra hệ thống</CardTitle><button className="text-xs text-accent hover:underline" onClick={() => refetch()}>{isFetching ? 'Đang kiểm tra...' : 'Kiểm tra lại'}</button></CardHeader>
        <CardContent className="space-y-3 text-sm">
          {isLoading && <Loading />}
          {error && <ErrorBox error={error} />}
          {data && Object.entries(data.checks).map(([k, v]) => (
            <div key={k} className="flex gap-3">
              {v.ok ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <XCircle className="h-5 w-5 text-red-500" />}
              <div><div className="font-medium">{LABEL[k] ?? k}</div><div className="text-xs text-slate-500">{v.detail}</div></div>
            </div>
          ))}
          <p className="pt-2 text-xs text-slate-400">API: {API_URL}</p>
        </CardContent>
      </Card>
      <CompanyCard />
      <TaxRatesCard />
    </div>
  );
}
