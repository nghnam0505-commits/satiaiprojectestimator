'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { Customer } from './types';

export function useCustomers(search?: string) {
  return useQuery({ queryKey: ['customers', search ?? ''], queryFn: () => api<Customer[]>(`/customers${search ? `?search=${encodeURIComponent(search)}` : ''}`) });
}

export function useFilterOptions() {
  return useQuery({
    queryKey: ['project-filter-options'],
    queryFn: () => api<{ projectGroups: string[]; managers: string[]; projectTypes: string[] }>('/projects/filter-options'),
  });
}
