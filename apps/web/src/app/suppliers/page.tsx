'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSuppliers } from '@/lib/queries';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Dialog } from '@/components/ui/dialog';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { SupplierForm } from '@/components/supplier-form';
import { LibraryImportButton } from '@/components/library-import-dialog';

export default function SuppliersPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const { data, isLoading, error } = useSuppliers(search);
  return (
    <div>
      <PageHeader title="Nhà cung cấp" description="Danh mục nhà cung cấp và báo giá" actions={<><LibraryImportButton kind="SUPPLIER" invalidate={['suppliers']} /><Button variant="accent" onClick={() => setCreating(true)}>+ Thêm nhà cung cấp</Button></>} />
      <Card>
        <div className="p-3"><Input placeholder="Tìm theo tên, mã, MST, điện thoại..." value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-md" /></div>
        {isLoading && <Loading />}
        {error && <ErrorBox error={error} className="m-3" />}
        {data?.length === 0 && <Empty>Chưa có nhà cung cấp.</Empty>}
        {data && data.length > 0 && (
          <Table>
            <thead><tr><Th>Mã</Th><Th>Tên nhà cung cấp</Th><Th>MST</Th><Th>Liên hệ</Th><Th>Thanh toán</Th><Th className="text-center">Báo giá</Th><Th className="text-center">Vật tư</Th></tr></thead>
            <tbody>
              {data.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <Td className="font-mono text-xs">{s.code}</Td>
                  <Td><Link href={`/suppliers/${s.id}`} className="font-medium text-navy hover:underline">{s.name}</Link></Td>
                  <Td>{s.taxCode ?? '—'}</Td>
                  <Td className="text-xs">{[s.contactName, s.phone].filter(Boolean).join(' · ') || '—'}</Td>
                  <Td className="text-xs">{s.paymentTerms ?? '—'}</Td>
                  <Td className="num text-center">{s._count?.quotes ?? 0}</Td>
                  <Td className="num text-center">{s._count?.materials ?? 0}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Dialog open={creating} onClose={() => setCreating(false)} title="Thêm nhà cung cấp" className="max-w-2xl">
        <SupplierForm onDone={(s) => { setCreating(false); router.push(`/suppliers/${s.id}`); }} />
      </Dialog>
    </div>
  );
}
