'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { SessionDto } from '@notch/shared/types';
import { loginSchema, type LoginInput } from '@notch/shared/validation';
import { Loader2, Mail } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { OAuthButtons } from '@/components/oauth-buttons';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useProviders } from '@/hooks/use-providers';
import { useEnter } from '@/hooks/use-session';
import { api } from '@/lib/api';

export default function LoginPage() {
  const [magicLink, setMagicLink] = useState(false);
  return (
    <Suspense>
      {magicLink ? (
        <MagicLinkForm onBack={() => setMagicLink(false)} />
      ) : (
        <LoginForm onMagicLink={() => setMagicLink(true)} />
      )}
    </Suspense>
  );
}

const OAUTH_ERRORS: Record<string, string> = {
  oauth_failed: 'Signing in with that provider did not work. Try again or use another way.',
  oauth_unavailable: 'That provider is not set up on this server.',
};

function LoginForm({ onMagicLink }: { onMagicLink: () => void }) {
  const enter = useEnter();
  const providers = useProviders();
  const oauthError = OAUTH_ERRORS[useSearchParams().get('error') ?? ''];
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });
  const problem = errors.root?.message ?? oauthError;

  const submit = handleSubmit(async (input) => {
    try {
      enter(await api.post<SessionDto>('/auth/login', input));
    } catch (error) {
      setError('root', { message: (error as Error).message });
    }
  });

  return (
    <div className="space-y-6" data-testid="auth-login-form">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
        <p className="text-muted-foreground text-sm">Sign in to your account to continue</p>
      </div>
      <OAuthButtons providers={providers} />

      <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4">
        {problem && (
          <p role="alert" className="text-destructive text-sm">
            {problem}
          </p>
        )}
        <div className="space-y-2">
          <label htmlFor="email" className="text-sm font-medium">
            Email
          </label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            aria-invalid={!!errors.email}
            {...register('email')}
          />
          {errors.email && <p className="text-destructive text-xs">Enter your email address</p>}
        </div>
        <div className="space-y-2">
          <label htmlFor="password" className="text-sm font-medium">
            Password
          </label>
          <PasswordInput
            id="password"
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            {...register('password')}
          />
          {errors.password && <p className="text-destructive text-xs">Enter your password</p>}
        </div>
        <Button
          type="submit"
          className="w-full"
          disabled={isSubmitting}
          data-testid="auth-login-submit"
        >
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Sign in
        </Button>
      </form>

      {providers?.magicLink && (
        <button
          onClick={onMagicLink}
          className="text-muted-foreground hover:text-foreground flex w-full items-center justify-center gap-2 text-sm"
        >
          <Mail className="h-4 w-4" />
          Forgot your password? Sign in with a magic link
        </button>
      )}
      <p className="text-muted-foreground text-center text-sm">
        Don&apos;t have an account?{' '}
        <Link href="/register" className="text-primary font-medium hover:underline">
          Sign up
        </Link>
      </p>
    </div>
  );
}

function MagicLinkForm({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setState('sending');
    setError('');
    try {
      await api.post('/auth/magic-link', { email });
      setState('sent');
    } catch (e) {
      setError((e as Error).message);
      setState('idle');
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">
          {state === 'sent' ? 'Check your email' : 'Magic link'}
        </h1>
        <p className="text-muted-foreground text-sm">
          {state === 'sent'
            ? `We sent a sign-in link to ${email}. It works once, for 15 minutes.`
            : 'Enter your email and we send you a sign-in link'}
        </p>
      </div>
      {state !== 'sent' && (
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <Input
            type="email"
            aria-label="Email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
          />
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={state === 'sending'}>
            Send link
          </Button>
        </form>
      )}
      <Button variant="ghost" className="w-full" onClick={onBack}>
        Back to sign in
      </Button>
    </div>
  );
}
