'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { Customer, MaterialCategory, Supplier, Unit } from './types';

export function useCustomers(search?: string) {
  return useQuery({ queryKey: ['customers', search ?? ''], queryFn: () => api<Customer[]>(`/customers${search ? `?search=${encodeURIComponent(search)}` : ''}`) });
}

export function useFilterOptions() {
  return useQuery({
    queryKey: ['project-filter-options'],
    queryFn: () => api<{ projectGroups: string[]; managers: string[]; projectTypes: string[] }>('/projects/filter-options'),
  });
}

export function useUnits() {
  return useQuery({ queryKey: ['units'], queryFn: () => api<Unit[]>('/units'), staleTime: 60_000 });
}
export function useCategories() {
  return useQuery({ queryKey: ['material-categories'], queryFn: () => api<MaterialCategory[]>('/material-categories'), staleTime: 60_000 });
}
export function useSuppliers(search?: string) {
  return useQuery({ queryKey: ['suppliers', search ?? ''], queryFn: () => api<Supplier[]>(`/suppliers${search ? `?search=${encodeURIComponent(search)}` : ''}`) });
}
export function useDisciplines() {
  return useQuery({ queryKey: ['disciplines'], queryFn: () => api<import('./types').Discipline[]>('/disciplines'), staleTime: 60_000 });
}
