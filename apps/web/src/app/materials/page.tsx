'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { DISCIPLINES } from '@sati/shared-types';
import { api, qs } from '@/lib/api';
import type { Material, Paged } from '@/lib/types';
import { useCategories } from '@/lib/queries';
import { formatDate, formatVnd } from '@/lib/format';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { MaterialForm } from '@/components/material-form';
import { PriceStatus } from '@/components/price-status';
import { LibraryImportButton } from '@/components/library-import-dialog';

function MaterialsInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [disciplineCode, setDiscipline] = useState('');
  const [priceStatus, setPriceStatus] = useState(sp.get('priceStatus') ?? 'ALL');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const cats = useCategories();
  const params = { search, categoryId, disciplineCode, priceStatus, page, pageSize: 50 };
  const { data, isLoading, error } = useQuery({ queryKey: ['materials', params], queryFn: () => api<Paged<Material>>(`/materials${qs(params)}`) });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <div>
      <PageHeader
        title="Thư viện vật tư"
        description="Danh mục vật tư, thiết bị, nhân công dùng chung cho mọi dự án"
        actions={
          <>
            <LibraryImportButton kind="MATERIAL" invalidate={['materials', 'units']} note="Nhập danh mục vật tư (không kèm giá). Giá vốn nhập qua báo giá nhà cung cấp, hoặc import bảng dự toán/báo giá trong Hồ sơ dự án." />
            <Button variant="accent" onClick={() => setCreating(true)}>+ Thêm vật tư</Button>
          </>
        }
      />
      <Card>
        <div className="grid gap-2 p-3 md:grid-cols-4">
          <Input placeholder="Tìm theo tên (không dấu), mã, model, thương hiệu..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          <Select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }} aria-label="Nhóm vật tư">
            <option value="">Tất cả nhóm</option>
            {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
          </Select>
          <Select value={disciplineCode} onChange={(e) => { setDiscipline(e.target.value); setPage(1); }} aria-label="Bộ môn">
            <option value="">Tất cả bộ môn</option>
            {Object.entries(DISCIPLINES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select value={priceStatus} onChange={(e) => { setPriceStatus(e.target.value); setPage(1); }} aria-label="Tình trạng giá">
            <option value="ALL">Mọi tình trạng giá</option>
            <option value="MISSING">Chưa có giá</option>
            <option value="HAS_PRICE">Có giá</option>
            <option value="EXPIRED">Chỉ có báo giá hết hạn</option>
          </Select>
        </div>
        {isLoading && <Loading />}
        {error && <ErrorBox error={error} className="m-3" />}
        {data?.items.length === 0 && <Empty>Chưa có vật tư phù hợp.</Empty>}
        {data && data.items.length > 0 && (
          <>
            <Table>
              <thead><tr><Th>Mã</Th><Th>Tên vật tư</Th><Th>Nhóm</Th><Th>Thương hiệu / Model</Th><Th>ĐVT</Th><Th className="text-right">Giá vốn mới nhất</Th><Th>Ngày giá</Th><Th>Tình trạng</Th></tr></thead>
              <tbody>
                {data.items.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <Td className="font-mono text-xs">{m.code}</Td>
                    <Td>
                      <Link href={`/materials/${m.id}`} className="font-medium text-navy hover:underline">{m.name}</Link>
                      {!m.isActive && <Badge className="ml-2">Ngừng dùng</Badge>}
                    </Td>
                    <Td className="text-xs">{m.category?.name ?? '—'}</Td>
                    <Td className="text-xs">{[m.brand?.name, m.model].filter(Boolean).join(' · ') || '—'}</Td>
                    <Td>{m.unit.name}</Td>
                    <Td className="num text-right">{m.latestQuote ? formatVnd(m.latestQuote.unitCost) : '—'}</Td>
                    <Td className="text-xs">{m.latestQuote ? formatDate(m.latestQuote.quoteDate) : '—'}</Td>
                    <Td><PriceStatus m={m} /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="flex items-center justify-between p-3 text-xs text-slate-500">
              <span>{data.total} vật tư</span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</Button>
                <span>Trang {page}/{pages}</span>
                <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Sau</Button>
              </div>
            </div>
          </>
        )}
      </Card>
      <Dialog open={creating} onClose={() => setCreating(false)} title="Thêm vật tư" className="max-w-3xl">
        <MaterialForm onDone={(m) => { setCreating(false); router.push(`/materials/${m.id}`); }} />
      </Dialog>
    </div>
  );
}

export default function MaterialsPage() {
  return <Suspense fallback={<Loading />}><MaterialsInner /></Suspense>;
}
