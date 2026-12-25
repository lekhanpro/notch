'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { WorkspaceDto } from '@notch/shared/types';
import { createWorkspaceSchema } from '@notch/shared/validation';
import { ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SESSION_KEY, useSession, useSignOut } from '@/hooks/use-session';
import { useAction } from '@/hooks/use-workspace';
import { api } from '@/lib/api';

export default function WorkspacesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const signOut = useSignOut();
  const enter = async (workspace: WorkspaceDto) => {
    await queryClient.invalidateQueries({ queryKey: SESSION_KEY });
    router.push(`/${workspace.slug}`);
  };
  const accept = useAction((id: string) => api.post<WorkspaceDto>(`/invites/${id}/accept`), {
    refresh: [],
    onSuccess: enter,
  });

  if (!session) return null;
  const { workspaces, invites, emailVerified } = session;

  return (
    <main className="mx-auto max-w-lg space-y-8 px-4 py-16">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Welcome, {session.name}</h1>
        <p className="text-muted-foreground text-sm">
          {workspaces.length > 0
            ? 'Choose a workspace or create a new one.'
            : 'Create your first workspace to get started.'}
        </p>
      </div>

      {invites.map((invite) => (
        <Card key={invite.id} className="flex items-center justify-between gap-4 p-4">
          <p className="text-sm">
            You are invited to <strong>{invite.workspace.name}</strong> as {invite.role}
          </p>
          <Button size="sm" onClick={() => accept.mutate(invite.id)} disabled={accept.isPending}>
            Accept
          </Button>
        </Card>
      ))}

      {workspaces.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-xl border">
          {workspaces.map((workspace) => (
            <li key={workspace.id}>
              <Link
                href={`/${workspace.slug}`}
                className="bg-card hover:bg-accent flex items-center gap-3 p-4"
              >
                <span className="bg-primary text-primary-foreground flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-bold">
                  {workspace.name[0]?.toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{workspace.name}</span>
                  <span className="text-muted-foreground text-xs capitalize">{workspace.role}</span>
                </span>
                <ChevronRight className="text-muted-foreground h-4 w-4" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <CreateWorkspace onCreated={enter} />

      <div className="text-muted-foreground space-y-2 text-sm">
        {!emailVerified && (
          <p>
            Expecting an invite? Your address {session.email} is not verified yet. Sign out and sign
            in with a magic link once to verify it.
          </p>
        )}
        <button className="hover:text-foreground underline" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
    </main>
  );
}

function CreateWorkspace({ onCreated }: { onCreated: (workspace: WorkspaceDto) => unknown }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const create = useAction(
    (input: { name: string; slug: string }) => api.post<WorkspaceDto>('/workspaces', input),
    { refresh: [], onSuccess: (w) => void onCreated(w), onError: (e) => setError(e.message) },
  );
  const slug = slugify(name);

  function submit(event: FormEvent) {
    event.preventDefault();
    const input = createWorkspaceSchema.safeParse({ name: name.trim(), slug });
    if (input.success) create.mutate(input.data);
    else setError(input.error.issues[0]?.message ?? 'Check the name');
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor="workspace-name" className="text-sm font-medium">
        New workspace
      </label>
      <div className="flex gap-2">
        <Input
          id="workspace-name"
          placeholder="Acme Corp"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError('');
          }}
          aria-describedby="workspace-hint"
        />
        <Button type="submit" disabled={!name.trim() || create.isPending}>
          <Plus className="h-4 w-4" />
          Create
        </Button>
      </div>
      <p id="workspace-hint" className="text-xs">
        {error ? (
          <span role="alert" className="text-destructive">
            {error}
          </span>
        ) : (
          <span className="text-muted-foreground">Address: /{slug}</span>
        )}
      </p>
    </form>
  );
}

function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-')
    .slice(0, 50)
    .replace(/^-|-$/g, '');
}
