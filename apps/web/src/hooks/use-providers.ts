'use client';

import { useQuery } from '@tanstack/react-query';
import type { AuthProvidersDto } from '@notch/shared/types';
import { api } from '@/lib/api';

export const useProviders = () =>
  useQuery({
    queryKey: ['auth-providers'],
    queryFn: () => api.get<AuthProvidersDto>('/auth/providers'),
    staleTime: Infinity,
  }).data;
