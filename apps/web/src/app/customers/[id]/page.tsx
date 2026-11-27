'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Star, Trash2 } from 'lucide-react';
import { contactSchema, type ContactInput } from '@sati/shared-types';
import { api } from '@/lib/api';
import type { Contact, Customer } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { Dialog } from '@/components/ui/dialog';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { StatusBadge } from '@/components/status-badge';
import { CustomerForm, CUSTOMER_TYPE_LABELS } from '@/components/customer-form';

function ContactForm({ customerId, contact, onDone }: { customerId: string; contact?: Contact; onDone: () => void }) {
  const qc = useQueryClient();
  const { register, handleSubmit, formState: { errors } } = useForm<ContactInput>({
    resolver: zodResolver(contactSchema),
    defaultValues: { fullName: contact?.fullName ?? '', position: contact?.position ?? '', phone: contact?.phone ?? '', email: contact?.email ?? '', isPrimary: contact?.isPrimary ?? false, note: contact?.note ?? '' },
  });
  const m = useMutation({
    mutationFn: (b: ContactInput) =>
      contact ? api(`/customers/${customerId}/contacts/${contact.id}`, { method: 'PUT', json: b }) : api(`/customers/${customerId}/contacts`, { method: 'POST', json: b }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customer', customerId] });
      qc.invalidateQueries({ queryKey: ['customers'] });
      onDone();
    },
  });
  return (
    <form onSubmit={handleSubmit((v) => m.mutate(v))} className="grid gap-3 md:grid-cols-2">
      <Field label="Họ tên *" error={errors.fullName?.message}><Input {...register('fullName')} autoFocus /></Field>
      <Field label="Chức vụ"><Input {...register('position')} /></Field>
      <Field label="Điện thoại"><Input {...register('phone')} /></Field>
      <Field label="Email" error={errors.email?.message}><Input {...register('email')} /></Field>
      <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" {...register('isPrimary')} /> Người liên hệ chính</label>
      {m.error && <ErrorBox error={m.error} className="md:col-span-2" />}
      <div className="flex justify-end md:col-span-2"><Button type="submit" variant="accent" disabled={m.isPending}>Lưu</Button></div>
    </form>
  );
}

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const { data: c, isLoading, error } = useQuery({ queryKey: ['customer', id], queryFn: () => api<Customer>(`/customers/${id}`) });
  const [editing, setEditing] = useState(false);
  const [contactDialog, setContactDialog] = useState<{ contact?: Contact } | null>(null);
  const [removeContact, setRemoveContact] = useState<Contact | null>(null);
  const [removing, setRemoving] = useState(false);

  const delContact = useMutation({
    mutationFn: (cid: string) => api(`/customers/${id}/contacts/${cid}`, { method: 'DELETE' }),
    onSuccess: () => { setRemoveContact(null); qc.invalidateQueries({ queryKey: ['customer', id] }); },
  });
  const delCustomer = useMutation({
    mutationFn: () => api(`/customers/${id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['customers'] }); router.push('/customers'); },
  });

  if (isLoading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  if (!c) return null;
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between">
        <div>
          <Link href="/customers" className="text-xs text-accent hover:underline">← Danh sách khách hàng</Link>
          <h1 className="mt-1 text-xl font-semibold text-navy">{c.name}</h1>
          <div className="text-sm text-slate-500"><span className="font-mono">{c.code}</span> · {CUSTOMER_TYPE_LABELS[c.customerType]}</div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Sửa</Button>
          <Button variant="ghost" onClick={() => setRemoving(true)} title="Xóa khách hàng"><Trash2 className="h-4 w-4 text-red-600" /></Button>
        </div>
      </div>
      <Card>
        <CardHeader><CardTitle>Thông tin</CardTitle></CardHeader>
        <CardContent className="grid gap-4 text-sm md:grid-cols-4">
          <div><div className="text-xs text-slate-500">Mã số thuế</div>{c.taxCode ?? '—'}</div>
          <div><div className="text-xs text-slate-500">Điện thoại</div>{c.phone ?? '—'}</div>
          <div><div className="text-xs text-slate-500">Email</div>{c.email ?? '—'}</div>
          <div><div className="text-xs text-slate-500">Địa chỉ</div>{c.address ?? '—'}</div>
          {c.note && <div className="md:col-span-4"><div className="text-xs text-slate-500">Ghi chú</div>{c.note}</div>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Người liên hệ</CardTitle><Button size="sm" variant="outline" onClick={() => setContactDialog({})}>+ Thêm</Button></CardHeader>
        {c.contacts.length === 0 ? <Empty>Chưa có người liên hệ.</Empty> : (
          <Table>
            <thead><tr><Th>Họ tên</Th><Th>Chức vụ</Th><Th>Điện thoại</Th><Th>Email</Th><Th /></tr></thead>
            <tbody>
              {c.contacts.map((ct) => (
                <tr key={ct.id}>
                  <Td className="font-medium">{ct.isPrimary && <Star className="mr-1 inline h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-label="Liên hệ chính" />}{ct.fullName}</Td>
                  <Td>{ct.position ?? '—'}</Td><Td>{ct.phone ?? '—'}</Td><Td>{ct.email ?? '—'}</Td>
                  <Td className="whitespace-nowrap text-right">
                    <Button size="icon" variant="ghost" onClick={() => setContactDialog({ contact: ct })} title="Sửa"><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => setRemoveContact(ct)} title="Xóa"><Trash2 className="h-4 w-4 text-red-600" /></Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Card>
        <CardHeader><CardTitle>Dự án của khách hàng</CardTitle></CardHeader>
        {!c.projects?.length ? <Empty>Chưa có dự án.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {c.projects.map((p) => (
              <li key={p.id} className="flex items-center justify-between px-5 py-2 text-sm">
                <Link href={`/projects/${p.id}`} className="text-navy hover:underline"><span className="mr-2 font-mono text-xs text-slate-500">{p.code}</span>{p.name}</Link>
                <StatusBadge status={p.status} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Dialog open={editing} onClose={() => setEditing(false)} title="Sửa khách hàng" className="max-w-2xl">
        <CustomerForm customer={c} onDone={() => setEditing(false)} />
      </Dialog>
      <Dialog open={!!contactDialog} onClose={() => setContactDialog(null)} title={contactDialog?.contact ? 'Sửa người liên hệ' : 'Thêm người liên hệ'} className="max-w-2xl">
        {contactDialog && <ContactForm customerId={c.id} contact={contactDialog.contact} onDone={() => setContactDialog(null)} />}
      </Dialog>
      <Dialog open={!!removeContact} onClose={() => setRemoveContact(null)} title="Xác nhận xóa người liên hệ">
        <p className="text-sm">Xóa người liên hệ <b>{removeContact?.fullName}</b>?</p>
        {delContact.error && <ErrorBox error={delContact.error} className="mt-3" />}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setRemoveContact(null)}>Hủy</Button>
          <Button variant="destructive" onClick={() => removeContact && delContact.mutate(removeContact.id)}>Xóa</Button>
        </div>
      </Dialog>
      <Dialog open={removing} onClose={() => setRemoving(false)} title="Xác nhận xóa khách hàng">
        <p className="text-sm">Xóa khách hàng <b>{c.name}</b>? Không thể xóa khi khách hàng còn dự án.</p>
        {delCustomer.error && <ErrorBox error={delCustomer.error} className="mt-3" />}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setRemoving(false)}>Hủy</Button>
          <Button variant="destructive" onClick={() => delCustomer.mutate()}>Xóa</Button>
        </div>
      </Dialog>
    </div>
  );
}
