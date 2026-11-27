'use client';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { projectSchema, type ProjectInput } from '@sati/shared-types';
import { api } from '@/lib/api';
import type { Project } from '@/lib/types';
import { parseVndInput } from '@/lib/format';
import { useCustomers } from '@/lib/queries';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { ErrorBox } from '@/components/ui/states';

type FormValues = Record<keyof ProjectInput, string>;

function toForm(p?: Project): FormValues {
  const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));
  return {
    name: s(p?.name), customerId: s(p?.customerId), contactId: s(p?.contactId), location: s(p?.location),
    siteAddress: s(p?.siteAddress), projectType: s(p?.projectType), projectGroup: s(p?.projectGroup),
    areaM2: s(p?.areaM2), floors: s(p?.floors), headcount: s(p?.headcount), durationDays: s(p?.durationDays),
    budgetVnd: s(p?.budgetVnd), startDate: p?.startDate?.slice(0, 10) ?? '', expectedEndDate: p?.expectedEndDate?.slice(0, 10) ?? '',
    managerName: s(p?.managerName), scopeOfWork: s(p?.scopeOfWork), note: s(p?.note),
  };
}

export function ProjectForm({ project }: { project?: Project }) {
  const router = useRouter();
  const qc = useQueryClient();
  const customers = useCustomers();
  const {
    register, handleSubmit, watch, setValue, formState: { errors },
  } = useForm<FormValues>({
    defaultValues: toForm(project),
    resolver: async (values, ctx, opts) => {
      // Chuẩn hóa số tiền kiểu Việt Nam (1.500.000) trước khi validate bằng schema dùng chung.
      const normalized = { ...values, budgetVnd: parseVndInput(values.budgetVnd ?? ''), areaM2: (values.areaM2 ?? '').replace(',', '.') };
      const r = await zodResolver(projectSchema)(normalized, ctx, opts);
      return r as never;
    },
  });
  const customerId = watch('customerId');
  const contacts = customers.data?.find((c) => c.id === customerId)?.contacts ?? [];

  const mutation = useMutation({
    mutationFn: (body: ProjectInput) =>
      project ? api<Project>(`/projects/${project.id}`, { method: 'PUT', json: body }) : api<Project>('/projects', { method: 'POST', json: body }),
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ['projects'] });
      qc.invalidateQueries({ queryKey: ['project', saved.id] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      router.push(`/projects/${saved.id}`);
    },
  });

  const err = (k: keyof FormValues) => errors[k]?.message as string | undefined;

  return (
    <form onSubmit={handleSubmit((v) => mutation.mutate(v as unknown as ProjectInput))} className="space-y-4">
      {mutation.error && <ErrorBox error={mutation.error} />}
      <Card>
        <CardHeader><CardTitle>Thông tin chung</CardTitle>{project && <span className="font-mono text-xs text-slate-500">{project.code}</span>}</CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="Tên dự án *" error={err('name')} className="md:col-span-2"><Input {...register('name')} autoFocus /></Field>
          <Field label="Khách hàng" error={err('customerId')} hint="Chưa có? Tạo ở mục Khách hàng">
            <Select {...register('customerId', { onChange: () => setValue('contactId', '') })}>
              <option value="">— Chưa chọn —</option>
              {customers.data?.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
            </Select>
          </Field>
          <Field label="Người liên hệ" error={err('contactId')}>
            <Select {...register('contactId')} disabled={!customerId}>
              <option value="">— Chưa chọn —</option>
              {contacts.map((c) => <option key={c.id} value={c.id}>{c.fullName}{c.position ? ` (${c.position})` : ''}</option>)}
            </Select>
          </Field>
          <Field label="Loại công trình" error={err('projectType')}><Input {...register('projectType')} placeholder="VD: Văn phòng, Nhà xưởng, Trụ sở cơ quan" /></Field>
          <Field label="Nhóm dự án" error={err('projectGroup')}><Input {...register('projectGroup')} placeholder="VD: Nội thất + M&E" /></Field>
          <Field label="Địa điểm" error={err('location')}><Input {...register('location')} placeholder="Tỉnh/Thành phố" /></Field>
          <Field label="Địa chỉ công trình" error={err('siteAddress')}><Input {...register('siteAddress')} /></Field>
          <Field label="Người phụ trách" error={err('managerName')}><Input {...register('managerName')} /></Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Quy mô, thời gian và ngân sách</CardTitle></CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-4">
          <Field label="Diện tích (m²)" error={err('areaM2')}><Input {...register('areaM2')} inputMode="decimal" /></Field>
          <Field label="Số tầng" error={err('floors')}><Input {...register('floors')} inputMode="numeric" /></Field>
          <Field label="Số lượng nhân sự" error={err('headcount')}><Input {...register('headcount')} inputMode="numeric" /></Field>
          <Field label="Thời gian triển khai (ngày)" error={err('durationDays')}><Input {...register('durationDays')} inputMode="numeric" /></Field>
          <Field label="Ngân sách dự kiến (VNĐ)" error={err('budgetVnd')} hint="VD: 1.500.000.000" className="md:col-span-2"><Input {...register('budgetVnd')} inputMode="decimal" /></Field>
          <Field label="Ngày bắt đầu" error={err('startDate')}><Input type="date" {...register('startDate')} /></Field>
          <Field label="Ngày kết thúc dự kiến" error={err('expectedEndDate')}><Input type="date" {...register('expectedEndDate')} /></Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Phạm vi và ghi chú</CardTitle></CardHeader>
        <CardContent className="grid gap-4">
          <Field label="Phạm vi công việc" error={err('scopeOfWork')}><Textarea rows={5} {...register('scopeOfWork')} placeholder="Nội thất, điện, mạng, camera, cung cấp thiết bị..." /></Field>
          <Field label="Ghi chú" error={err('note')}><Textarea rows={3} {...register('note')} /></Field>
        </CardContent>
      </Card>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => router.back()}>Hủy</Button>
        <Button type="submit" variant="accent" disabled={mutation.isPending}>{mutation.isPending ? 'Đang lưu...' : project ? 'Lưu thay đổi' : 'Tạo dự án'}</Button>
      </div>
    </form>
  );
}
