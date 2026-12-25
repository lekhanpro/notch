'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { WorkspaceDto } from '@notch/shared/types';
import { updateWorkspaceSchema } from '@notch/shared/validation';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/status';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SESSION_KEY } from '@/hooks/use-session';
import { useAction, useWorkspace } from '@/hooks/use-workspace';
import { api } from '@/lib/api';

export default function SettingsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const workspace = useWorkspace();
  const { path, can } = workspace;
  const [name, setName] = useState(workspace.name);
  const [slug, setSlug] = useState(workspace.slug);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState('');

  const save = useAction((input: object) => api.patch<WorkspaceDto>(path, input), {
    refresh: [],
    onError: (e) => setError(e.message),
    onSuccess: async (saved) => {
      toast.success('Saved');
      // Open the new address first: the old one is gone once the session is refreshed.
      if (saved.slug !== workspace.slug) router.replace(`/${saved.slug}/settings`);
      await queryClient.invalidateQueries({ queryKey: SESSION_KEY });
    },
  });
  const remove = useAction(() => api.delete(path), {
    refresh: [],
    onSuccess: async () => {
      router.replace('/');
      await queryClient.invalidateQueries({ queryKey: SESSION_KEY });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const input = updateWorkspaceSchema.safeParse({ name: name.trim(), slug });
    setError(input.success ? '' : (input.error.issues[0]?.message ?? 'Check the form'));
    if (input.success) save.mutate(input.data);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8 p-4 sm:p-6">
      <PageHeader title="Settings" text="Name and address of this workspace." />

      <Card className="p-6">
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="name" className="text-sm font-medium">
              Name
            </label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label htmlFor="slug" className="text-sm font-medium">
              Address
            </label>
            <Input id="slug" value={slug} onChange={(e) => setSlug(e.target.value)} />
            <p className="text-muted-foreground text-xs">
              Lowercase letters, numbers and hyphens. Links with the old address stop working.
            </p>
          </div>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <Button type="submit" disabled={save.isPending}>
            Save
          </Button>
        </form>
      </Card>

      {can('workspace:delete') && (
        <Card className="border-destructive space-y-3 p-6">
          <h2 className="text-lg font-semibold">Delete workspace</h2>
          <p className="text-muted-foreground text-sm">
            Everyone loses access to its projects, boards and tasks. Type{' '}
            <strong className="text-foreground">{workspace.name}</strong> to confirm.
          </p>
          <div className="flex gap-2">
            <Input
              aria-label="Workspace name"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
            />
            <Button
              variant="destructive"
              disabled={confirmation !== workspace.name || remove.isPending}
              onClick={() => remove.mutate()}
            >
              Delete
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
