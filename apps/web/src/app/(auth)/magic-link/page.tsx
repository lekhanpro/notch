'use client';

import type { SessionDto } from '@notch/shared/types';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useEnter } from '@/hooks/use-session';
import { api } from '@/lib/api';

/** Waits for a click, so that mail scanners opening the link do not use it up. */
export default function MagicLinkPage() {
  const enter = useEnter();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function signIn() {
    setPending(true);
    try {
      const token = window.location.hash.slice(1);
      enter(await api.post<SessionDto>('/auth/magic-link/verify', { token }));
    } catch (e) {
      setError((e as Error).message);
      setPending(false);
    }
  }

  return (
    <div className="space-y-6 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Sign in to Notch</h1>
      {error ? (
        <>
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
          <Button asChild variant="outline" className="w-full">
            <Link href="/login">Back to sign in</Link>
          </Button>
        </>
      ) : (
        <Button className="w-full" disabled={pending} onClick={() => void signIn()}>
          Continue
        </Button>
      )}
    </div>
  );
}
