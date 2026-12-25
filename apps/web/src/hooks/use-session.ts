'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SessionDto } from '@notch/shared/types';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect } from 'react';
import { api, ApiError } from '@/lib/api';

export const SESSION_KEY = ['session'];

/** The signed-in user. Sends visitors without a session to the sign-in page. */
export function useSession() {
  const router = useRouter();
  const query = useQuery({
    queryKey: SESSION_KEY,
    queryFn: () => api.get<SessionDto>('/auth/session'),
  });
  const signedOut = query.error instanceof ApiError && query.error.status === 401;
  useEffect(() => {
    if (signedOut) router.replace('/login');
  }, [signedOut, router]);
  return { ...query, signedOut };
}

/** Stores a fresh session and opens the user's first workspace. */
export function useEnter() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return useCallback(
    (session: SessionDto) => {
      queryClient.clear();
      queryClient.setQueryData(SESSION_KEY, session);
      const first = session.invites.length === 0 ? session.workspaces[0] : undefined;
      router.push(first ? `/${first.slug}` : '/');
    },
    [queryClient, router],
  );
}

export function useSignOut() {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await api.post('/auth/logout');
    queryClient.clear();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load drops all state
    window.location.assign('/login');
  }, [queryClient]);
}
