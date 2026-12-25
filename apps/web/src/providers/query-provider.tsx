'use client';

import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api';

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // Asking again does not change a "no".
            retry: (failures, error) =>
              failures < 2 && !(error instanceof ApiError && error.status in CLIENT_ERRORS),
          },
          mutations: { onError: (error) => toast.error(error.message) },
        },
      }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const CLIENT_ERRORS = { 400: true, 401: true, 403: true, 404: true };
