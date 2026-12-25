'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { SessionDto } from '@notch/shared/types';
import { registerSchema } from '@notch/shared/validation';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { OAuthButtons } from '@/components/oauth-buttons';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useProviders } from '@/hooks/use-providers';
import { useEnter } from '@/hooks/use-session';
import { api } from '@/lib/api';

const formSchema = registerSchema
  .extend({ confirmPassword: z.string() })
  .refine((form) => form.password === form.confirmPassword, {
    message: 'The passwords are not the same',
    path: ['confirmPassword'],
  });
type Form = z.infer<typeof formSchema>;

export default function RegisterPage() {
  const enter = useEnter();
  const providers = useProviders();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Form>({ resolver: zodResolver(formSchema) });

  const submit = handleSubmit(async ({ name, email, password }) => {
    try {
      enter(await api.post<SessionDto>('/auth/register', { name, email, password }));
    } catch (error) {
      setError('root', { message: (error as Error).message });
    }
  });

  return (
    <div className="space-y-6" data-testid="auth-signup-flow">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Create an account</h1>
        <p className="text-muted-foreground text-sm">Get started with Notch for free</p>
      </div>
      <OAuthButtons providers={providers} />

      <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4">
        {errors.root && (
          <p role="alert" className="text-destructive text-sm">
            {errors.root.message}
          </p>
        )}
        <Field id="name" label="Full name" error={errors.name?.message}>
          <Input id="name" autoComplete="name" {...register('name')} />
        </Field>
        <Field id="email" label="Email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" {...register('email')} />
        </Field>
        <Field
          id="password"
          label="Password (8 or more characters)"
          error={errors.password?.message}
        >
          <PasswordInput id="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Field id="confirm" label="Repeat password" error={errors.confirmPassword?.message}>
          <PasswordInput
            id="confirm"
            autoComplete="new-password"
            {...register('confirmPassword')}
          />
        </Field>
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Create account
        </Button>
      </form>

      <p className="text-muted-foreground text-center text-sm">
        Already have an account?{' '}
        <Link href="/login" className="text-primary font-medium hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </div>
  );
}
