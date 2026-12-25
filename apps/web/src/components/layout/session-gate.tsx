'use client';

import type { ReactNode } from 'react';
import { LoadError } from '@/components/status';
import { useSession } from '@/hooks/use-session';
import { SocketProvider } from '@/providers/socket-provider';

/** Renders its children only for signed-in users. */
export function SessionGate({ children }: { children: ReactNode }) {
  const { data, error, signedOut, refetch } = useSession();
  if (data && !signedOut) return <SocketProvider>{children}</SocketProvider>;
  if (error && !signedOut) return <LoadError error={error} retry={refetch} />;
  return (
    <div role="status" className="text-muted-foreground flex h-dvh items-center justify-center">
      Loading…
    </div>
  );
}
