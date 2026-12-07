'use client';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supplierSchema, type SupplierInput } from '@sati/shared-types';
import { api } from '@/lib/api';
import type { Supplier } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/input';
import { ErrorBox } from '@/components/ui/states';

export function SupplierForm({ supplier, onDone }: { supplier?: Supplier; onDone: (s: Supplier) => void }) {
  const qc = useQueryClient();
  const { register, handleSubmit, formState: { errors } } = useForm<SupplierInput>({
    resolver: zodResolver(supplierSchema),
    defaultValues: {
      name: supplier?.name ?? '', taxCode: supplier?.taxCode ?? '', address: supplier?.address ?? '', phone: supplier?.phone ?? '',
      email: supplier?.email ?? '', contactName: supplier?.contactName ?? '', paymentTerms: supplier?.paymentTerms ?? '',
      deliveryTerms: supplier?.deliveryTerms ?? '', warrantyTerms: supplier?.warrantyTerms ?? '', note: supplier?.note ?? '',
      isActive: supplier?.isActive ?? true,
    },
  });
  const m = useMutation({
    mutationFn: (body: SupplierInput) =>
      supplier ? api<Supplier>(`/suppliers/${supplier.id}`, { method: 'PUT', json: body }) : api<Supplier>('/suppliers', { method: 'POST', json: body }),
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ['suppliers'] });
      qc.invalidateQueries({ queryKey: ['supplier', s.id] });
      onDone(s);
    },
  });
  return (
    <form onSubmit={handleSubmit((v) => m.mutate(v))} className="grid gap-3 md:grid-cols-2">
      <Field label="Tên nhà cung cấp *" error={errors.name?.message} className="md:col-span-2"><Input {...register('name')} autoFocus /></Field>
      <Field label="Mã số thuế" error={errors.taxCode?.message}><Input {...register('taxCode')} /></Field>
      <Field label="Người liên hệ"><Input {...register('contactName')} /></Field>
      <Field label="Điện thoại"><Input {...register('phone')} /></Field>
      <Field label="Email" error={errors.email?.message}><Input {...register('email')} /></Field>
      <Field label="Địa chỉ" className="md:col-span-2"><Input {...register('address')} /></Field>
      <Field label="Điều khoản thanh toán"><Input {...register('paymentTerms')} /></Field>
      <Field label="Điều kiện giao hàng"><Input {...register('deliveryTerms')} /></Field>
      <Field label="Chính sách bảo hành" className="md:col-span-2"><Input {...register('warrantyTerms')} /></Field>
      <Field label="Ghi chú" className="md:col-span-2"><Textarea rows={2} {...register('note')} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register('isActive')} /> Đang giao dịch</label>
      {m.error && <ErrorBox error={m.error} className="md:col-span-2" />}
      <div className="flex justify-end md:col-span-2">
        <Button type="submit" variant="accent" disabled={m.isPending}>{m.isPending ? 'Đang lưu...' : 'Lưu'}</Button>
      </div>
    </form>
  );
}
