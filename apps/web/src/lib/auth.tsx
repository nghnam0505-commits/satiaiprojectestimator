'use client';
import { createContext, useContext } from 'react';
import { useQuery } from '@tanstack/react-query';
import { hasPermission, type AuthMe, type PermissionCode } from '@sati/shared-types';
import { api } from './api';

const AuthContext = createContext<AuthMe | null>(null);

export function useMeQuery(enabled: boolean) {
  return useQuery({ queryKey: ['auth', 'me'], queryFn: () => api<AuthMe>('/auth/me'), enabled, retry: false, staleTime: 60_000 });
}

export const AuthProvider = AuthContext.Provider;

/** Người dùng đang đăng nhập (null khi chưa tải xong / ở trang đăng nhập). */
export function useMe(): AuthMe | null {
  return useContext(AuthContext);
}

export function useCan(...perms: PermissionCode[]): boolean {
  return hasPermission(useMe(), ...perms);
}
