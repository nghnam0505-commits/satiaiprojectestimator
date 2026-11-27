'use client';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { customerSchema, type CustomerInput } from '@sati/shared-types';
import { api } from '@/lib/api';
import type { Customer } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { ErrorBox } from '@/components/ui/states';

export const CUSTOMER_TYPE_LABELS = { COMPANY: 'Doanh nghiệp', GOVERNMENT: 'Cơ quan nhà nước', INDIVIDUAL: 'Cá nhân', OTHER: 'Khác' } as const;

export function CustomerForm({ customer, onDone }: { customer?: Customer; onDone: (c: Customer) => void }) {
  const qc = useQueryClient();
  const { register, handleSubmit, formState: { errors } } = useForm<CustomerInput>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      name: customer?.name ?? '', customerType: customer?.customerType ?? 'COMPANY', taxCode: customer?.taxCode ?? '',
      address: customer?.address ?? '', phone: customer?.phone ?? '', email: customer?.email ?? '', note: customer?.note ?? '',
    },
  });
  const m = useMutation({
    mutationFn: (body: CustomerInput) =>
      customer ? api<Customer>(`/customers/${customer.id}`, { method: 'PUT', json: body }) : api<Customer>('/customers', { method: 'POST', json: body }),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['customer', c.id] });
      onDone(c);
    },
  });
  return (
    <form onSubmit={handleSubmit((v) => m.mutate(v))} className="grid gap-3 md:grid-cols-2">
      <Field label="Tên khách hàng *" error={errors.name?.message} className="md:col-span-2"><Input {...register('name')} autoFocus /></Field>
      <Field label="Loại khách hàng">
        <Select {...register('customerType')}>
          {Object.entries(CUSTOMER_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Field>
      <Field label="Mã số thuế" error={errors.taxCode?.message}><Input {...register('taxCode')} /></Field>
      <Field label="Điện thoại" error={errors.phone?.message}><Input {...register('phone')} /></Field>
      <Field label="Email" error={errors.email?.message}><Input {...register('email')} /></Field>
      <Field label="Địa chỉ" error={errors.address?.message} className="md:col-span-2"><Input {...register('address')} /></Field>
      <Field label="Ghi chú" className="md:col-span-2"><Textarea rows={2} {...register('note')} /></Field>
      {m.error && <ErrorBox error={m.error} className="md:col-span-2" />}
      <div className="flex justify-end md:col-span-2">
        <Button type="submit" variant="accent" disabled={m.isPending}>{m.isPending ? 'Đang lưu...' : 'Lưu'}</Button>
      </div>
    </form>
  );
}
