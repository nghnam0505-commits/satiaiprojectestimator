'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useCustomers } from '@/lib/queries';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Dialog } from '@/components/ui/dialog';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { CustomerForm, CUSTOMER_TYPE_LABELS } from '@/components/customer-form';

export default function CustomersPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const { data, isLoading, error } = useCustomers(search);
  return (
    <div>
      <PageHeader title="Khách hàng" description="Danh mục khách hàng và người liên hệ" actions={<Button variant="accent" onClick={() => setCreating(true)}>+ Thêm khách hàng</Button>} />
      <Card>
        <div className="p-3"><Input placeholder="Tìm theo tên, mã, MST, điện thoại..." value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-md" /></div>
        {isLoading && <Loading />}
        {error && <ErrorBox error={error} className="m-3" />}
        {data?.length === 0 && <Empty>Chưa có khách hàng.</Empty>}
        {data && data.length > 0 && (
          <Table>
            <thead><tr><Th>Mã</Th><Th>Tên khách hàng</Th><Th>Loại</Th><Th>MST</Th><Th>Điện thoại</Th><Th>Liên hệ chính</Th><Th className="text-center">Số dự án</Th></tr></thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <Td className="font-mono text-xs">{c.code}</Td>
                  <Td><Link href={`/customers/${c.id}`} className="font-medium text-navy hover:underline">{c.name}</Link></Td>
                  <Td>{CUSTOMER_TYPE_LABELS[c.customerType]}</Td>
                  <Td>{c.taxCode ?? '—'}</Td>
                  <Td>{c.phone ?? '—'}</Td>
                  <Td>{c.contacts[0]?.fullName ?? '—'}</Td>
                  <Td className="num text-center">{c._count?.projects ?? 0}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Dialog open={creating} onClose={() => setCreating(false)} title="Thêm khách hàng" className="max-w-2xl">
        <CustomerForm onDone={(c) => { setCreating(false); router.push(`/customers/${c.id}`); }} />
      </Dialog>
    </div>
  );
}
