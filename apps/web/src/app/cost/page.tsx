'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { COST_BASES, COST_BASIS_LABELS } from '@sati/shared-types';
import { api, qs } from '@/lib/api';
import type { Material, Paged } from '@/lib/types';
import { formatDate, formatVnd } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { PriceStatus } from '@/components/price-status';

const BASIS_HELP: Record<string, string> = {
  EX_VAT: 'Giá NCC sau chiết khấu, đã tách VAT. Không cộng vận chuyển.',
  INC_VAT: 'Như trên nhưng tính cả VAT đầu vào (khi không được khấu trừ).',
  DELIVERED_SITE: 'Giá NCC đã gồm vận chuyển đến công trình – không được cộng thêm vận chuyển.',
  WAREHOUSE: 'Giá chưa VAT + vận chuyển về kho.',
  WITH_SHIPPING: 'Giá chưa VAT + vận chuyển (nếu giá NCC chưa gồm vận chuyển).',
};

/** Quản lý giá vốn: tổng quan giá vốn mới nhất của từng vật tư và phương pháp tính. */
export default function CostPage() {
  const [search, setSearch] = useState('');
  const [priceStatus, setPriceStatus] = useState('ALL');
  const [page, setPage] = useState(1);
  const params = { search, priceStatus, page, pageSize: 100 };
  const { data, isLoading, error } = useQuery({ queryKey: ['materials', 'cost', params], queryFn: () => api<Paged<Material>>(`/materials${qs(params)}`) });
  return (
    <div className="space-y-5">
      <PageHeader title="Quản lý giá vốn" description="Giá vốn lấy từ báo giá nhà cung cấp – mỗi lần báo giá được lưu lịch sử, không ghi đè" />
      <Card>
        <CardHeader><CardTitle>Phương pháp tính giá vốn</CardTitle></CardHeader>
        <CardContent className="grid gap-2 text-xs md:grid-cols-2">
          {COST_BASES.map((b) => <div key={b}><b>{COST_BASIS_LABELS[b]}</b>: {BASIS_HELP[b]}</div>)}
          <p className="text-slate-500 md:col-span-2">
            Giá thị trường và giá đã thầu chỉ là giá tham khảo, không bao giờ được dùng làm giá vốn. Giá vốn do backend tính bằng số thập phân chính xác; thuế suất VAT nhập theo từng báo giá, không mặc định.
          </p>
        </CardContent>
      </Card>
      <Card>
        <div className="flex flex-wrap gap-2 p-3">
          <Input className="max-w-sm" placeholder="Tìm vật tư..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          <Select className="max-w-xs" value={priceStatus} onChange={(e) => { setPriceStatus(e.target.value); setPage(1); }} aria-label="Tình trạng giá">
            <option value="ALL">Mọi tình trạng giá</option><option value="MISSING">Chưa có giá</option>
            <option value="HAS_PRICE">Có giá</option><option value="EXPIRED">Chỉ có báo giá hết hạn</option>
          </Select>
        </div>
        {isLoading && <Loading />}
        {error && <ErrorBox error={error} className="m-3" />}
        {data?.items.length === 0 && <Empty>Không có vật tư phù hợp.</Empty>}
        {data && data.items.length > 0 && (
          <Table>
            <thead><tr><Th>Vật tư</Th><Th>ĐVT</Th><Th>NCC</Th><Th className="text-right">Đơn giá báo</Th><Th>Cơ sở</Th><Th className="text-right">Giá vốn</Th><Th>Ngày giá</Th><Th>Hiệu lực</Th><Th>Tình trạng</Th></tr></thead>
            <tbody>
              {data.items.map((m) => {
                const q = m.latestQuote;
                return (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <Td><Link className="font-medium text-navy hover:underline" href={`/materials/${m.id}`}>{m.name}</Link><div className="font-mono text-[11px] text-slate-400">{m.code}</div></Td>
                    <Td>{m.unit.name}</Td>
                    <Td className="text-xs">{q?.supplier?.name ?? '—'}</Td>
                    <Td className="num text-right">{q ? formatVnd(q.purchasePrice) : '—'}</Td>
                    <Td className="text-xs">{q ? COST_BASIS_LABELS[q.costBasis] : '—'}</Td>
                    <Td className="num text-right font-medium">{q ? formatVnd(q.unitCost) : '—'}</Td>
                    <Td className="text-xs">{q ? formatDate(q.quoteDate) : '—'}</Td>
                    <Td className="text-xs">{q?.validUntil ? formatDate(q.validUntil) : '—'}</Td>
                    <Td><PriceStatus m={m} /></Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
        {data && data.total > data.pageSize && (
          <div className="flex justify-end gap-2 p-3 text-xs">
            <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="disabled:opacity-40">← Trước</button>
            <span>Trang {page}</span>
            <button disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)} className="disabled:opacity-40">Sau →</button>
          </div>
        )}
      </Card>
    </div>
  );
}
