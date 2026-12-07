'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { COST_BASIS_LABELS } from '@sati/shared-types';
import { api } from '@/lib/api';
import type { Supplier } from '@/lib/types';
import { formatDate, formatVnd } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { SupplierForm } from '@/components/supplier-form';

export default function SupplierDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [editing, setEditing] = useState(false);
  const q = useQuery({ queryKey: ['supplier', id], queryFn: () => api<Supplier>(`/suppliers/${id}`) });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  const s = q.data!;
  const rows: [string, string | null][] = [
    ['Mã số thuế', s.taxCode], ['Người liên hệ', s.contactName], ['Điện thoại', s.phone], ['Email', s.email], ['Địa chỉ', s.address],
    ['Thanh toán', s.paymentTerms], ['Giao hàng', s.deliveryTerms], ['Bảo hành', s.warrantyTerms], ['Ghi chú', s.note],
  ];
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between">
        <div>
          <Link href="/suppliers" className="text-xs text-accent hover:underline">← Nhà cung cấp</Link>
          <h1 className="mt-1 text-xl font-semibold text-navy">{s.name}</h1>
          <p className="text-sm text-slate-500"><span className="font-mono">{s.code}</span>{!s.isActive && <Badge className="ml-2">Ngừng giao dịch</Badge>}</p>
        </div>
        <Button variant="outline" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Sửa</Button>
      </div>
      <Card><CardContent className="grid gap-3 text-sm md:grid-cols-3">
        {rows.map(([k, v]) => <div key={k}><div className="text-xs text-slate-500">{k}</div><div>{v || '—'}</div></div>)}
      </CardContent></Card>
      <Card>
        <CardHeader><CardTitle>Báo giá đã nhận</CardTitle></CardHeader>
        {s.quotes?.length === 0 && <Empty>Chưa có báo giá. Thêm báo giá từ trang chi tiết vật tư.</Empty>}
        {s.quotes && s.quotes.length > 0 && (
          <Table className="text-xs">
            <thead><tr><Th>Ngày</Th><Th>Vật tư</Th><Th className="text-right">Đơn giá báo</Th><Th>Cơ sở</Th><Th className="text-right">Giá vốn</Th><Th>Hiệu lực</Th></tr></thead>
            <tbody>
              {s.quotes.map((x) => (
                <tr key={x.id} className={x.isVoided ? 'text-slate-400 line-through' : ''}>
                  <Td>{formatDate(x.quoteDate)}</Td>
                  <Td>{x.material && <Link className="text-navy hover:underline" href={`/materials/${x.material.id}`}>{x.material.code} – {x.material.name}</Link>}</Td>
                  <Td className="num text-right">{formatVnd(x.purchasePrice)} / {x.unit?.name}</Td>
                  <Td>{COST_BASIS_LABELS[x.costBasis]}</Td>
                  <Td className="num text-right">{formatVnd(x.unitCost)}</Td>
                  <Td>{x.validUntil ? formatDate(x.validUntil) : '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Dialog open={editing} onClose={() => setEditing(false)} title="Sửa nhà cung cấp" className="max-w-2xl">
        <SupplierForm supplier={s} onDone={() => { setEditing(false); q.refetch(); }} />
      </Dialog>
    </div>
  );
}
