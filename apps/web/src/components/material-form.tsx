'use client';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DISCIPLINES, materialSchema, type MaterialInput } from '@sati/shared-types';
import { api, ApiError } from '@/lib/api';
import type { Material } from '@/lib/types';
import { useCategories, useUnits } from '@/lib/queries';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { ErrorBox } from '@/components/ui/states';

export function MaterialForm({ material, onDone }: { material?: Material; onDone: (m: Material) => void }) {
  const qc = useQueryClient();
  const units = useUnits();
  const cats = useCategories();
  const { register, handleSubmit, formState: { errors } } = useForm<MaterialInput>({
    resolver: zodResolver(materialSchema),
    defaultValues: {
      code: material?.code ?? '', name: material?.name ?? '', categoryId: material?.categoryId ?? '', disciplineCode: material?.disciplineCode ?? '',
      brand: material?.brand?.name ?? '', model: material?.model ?? '', origin: material?.origin ?? '', unitId: material?.unitId ?? '',
      specification: material?.specification ?? '', description: material?.description ?? '', isActive: material?.isActive ?? true,
    },
  });
  const m = useMutation({
    mutationFn: ({ body, force }: { body: MaterialInput; force?: boolean }) =>
      material
        ? api<Material>(`/materials/${material.id}`, { method: 'PUT', json: body })
        : api<Material>(`/materials${force ? '?confirmDuplicate=true' : ''}`, { method: 'POST', json: body }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['materials'] });
      qc.invalidateQueries({ queryKey: ['material', r.id] });
      qc.invalidateQueries({ queryKey: ['material-categories'] });
      onDone(r);
    },
  });
  const isDup = m.error instanceof ApiError && m.error.status === 409 && !material && m.error.message.includes('trùng tên');
  return (
    <form onSubmit={handleSubmit((v) => m.mutate({ body: v }))} className="grid gap-3 md:grid-cols-3">
      <Field label="Tên vật tư *" error={errors.name?.message} className="md:col-span-2"><Input {...register('name')} autoFocus /></Field>
      <Field label="Mã vật tư" hint="Để trống để hệ thống tự sinh (VT-xxxxx)" error={errors.code?.message}><Input {...register('code')} /></Field>
      <Field label="Đơn vị tính *" error={errors.unitId?.message}>
        <Select {...register('unitId')}>
          <option value="">— Chọn —</option>
          {units.data?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </Select>
      </Field>
      <Field label="Nhóm vật tư">
        <Select {...register('categoryId')}>
          <option value="">— Chưa phân nhóm —</option>
          {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
        </Select>
      </Field>
      <Field label="Bộ môn">
        <Select {...register('disciplineCode')}>
          <option value="">—</option>
          {Object.entries(DISCIPLINES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Field>
      <Field label="Thương hiệu" error={errors.brand?.message}><Input {...register('brand')} /></Field>
      <Field label="Model" error={errors.model?.message}><Input {...register('model')} /></Field>
      <Field label="Xuất xứ" error={errors.origin?.message}><Input {...register('origin')} /></Field>
      <Field label="Thông số kỹ thuật" className="md:col-span-3"><Textarea rows={3} {...register('specification')} /></Field>
      <Field label="Mô tả / ghi chú" className="md:col-span-3"><Textarea rows={2} {...register('description')} /></Field>
      <label className="flex items-center gap-2 text-sm md:col-span-3"><input type="checkbox" {...register('isActive')} /> Đang sử dụng</label>
      {m.error && <ErrorBox error={m.error} className="md:col-span-3" />}
      <div className="flex justify-end gap-2 md:col-span-3">
        {isDup && (
          <Button type="button" variant="outline" onClick={() => handleSubmit((v) => m.mutate({ body: v, force: true }))()}>
            Vẫn tạo vật tư mới
          </Button>
        )}
        <Button type="submit" variant="accent" disabled={m.isPending}>{m.isPending ? 'Đang lưu...' : 'Lưu'}</Button>
      </div>
    </form>
  );
}
