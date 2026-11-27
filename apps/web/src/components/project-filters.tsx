'use client';
import { PROJECT_STATUSES, PROJECT_STATUS_LABELS } from '@sati/shared-types';
import { Input, Select } from '@/components/ui/input';
import { useCustomers, useFilterOptions } from '@/lib/queries';

export interface ProjectFilter {
  search?: string; status?: string; customerId?: string; projectGroup?: string; managerName?: string; from?: string; to?: string;
}

export function ProjectFilters({ value, onChange, showSearch = true }: { value: ProjectFilter; onChange: (v: ProjectFilter) => void; showSearch?: boolean }) {
  const customers = useCustomers();
  const options = useFilterOptions();
  const set = (k: keyof ProjectFilter) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange({ ...value, [k]: e.target.value || undefined });
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
      {showSearch && <Input placeholder="Tìm theo tên, mã, địa điểm, khách hàng..." value={value.search ?? ''} onChange={set('search')} className="col-span-2" aria-label="Tìm kiếm" />}
      <Select value={value.status ?? ''} onChange={set('status')} aria-label="Trạng thái">
        <option value="">Tất cả trạng thái</option>
        {PROJECT_STATUSES.map((s) => (
          <option key={s} value={s}>{PROJECT_STATUS_LABELS[s]}</option>
        ))}
      </Select>
      <Select value={value.customerId ?? ''} onChange={set('customerId')} aria-label="Khách hàng">
        <option value="">Tất cả khách hàng</option>
        {customers.data?.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </Select>
      <Select value={value.projectGroup ?? ''} onChange={set('projectGroup')} aria-label="Nhóm dự án">
        <option value="">Tất cả nhóm dự án</option>
        {options.data?.projectGroups.map((g) => (
          <option key={g} value={g}>{g}</option>
        ))}
      </Select>
      <Select value={value.managerName ?? ''} onChange={set('managerName')} aria-label="Người phụ trách">
        <option value="">Tất cả người phụ trách</option>
        {options.data?.managers.map((m) => (
          <option key={m} value={m}>{m}</option>
        ))}
      </Select>
      <div className="col-span-2 flex items-center gap-1 md:col-span-1 xl:col-span-1">
        <Input type="date" value={value.from ?? ''} onChange={set('from')} aria-label="Từ ngày" title="Tạo từ ngày" />
        <Input type="date" value={value.to ?? ''} onChange={set('to')} aria-label="Đến ngày" title="Tạo đến ngày" />
      </div>
    </div>
  );
}
