'use client';

import { useQuery } from '@tanstack/react-query';
import { canChangeMember, Role } from '@notch/shared/rbac';
import type { InviteDto, MemberDto } from '@notch/shared/types';
import { UserPlus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PersonAvatar } from '@/components/person';
import { LoadError, PageHeader } from '@/components/status';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useSession } from '@/hooks/use-session';
import { useAction, useMembers, useWorkspace } from '@/hooks/use-workspace';
import { api } from '@/lib/api';

export default function MembersPage() {
  const { path, key, role: ownRole, can } = useWorkspace();
  const { data: session } = useSession();
  const { data: members, error, refetch } = useMembers();
  const [removing, setRemoving] = useState<MemberDto | null>(null);
  const setRole = useAction(
    ({ id, role }: { id: string; role: Role }) => api.patch(`${path}/members/${id}`, { role }),
    { refresh: [key('members')], onSuccess: () => toast.success('Role changed') },
  );
  const remove = useAction((id: string) => api.delete(`${path}/members/${id}`), {
    refresh: [key('members')],
  });

  if (error) return <LoadError error={error} retry={refetch} />;

  return (
    <div className="mx-auto max-w-3xl space-y-8 p-4 sm:p-6">
      <PageHeader title="Members" text="Who can use this workspace, and what they may do." />
      {can('member:invite') && <Invites />}

      <Card className="divide-y">
        {members?.map((member) => {
          const { user, role, id } = member;
          const isSelf = user.id === session?.id;
          const canChange = !isSelf && canChangeMember(ownRole, role);
          return (
            <div key={id} className="flex flex-wrap items-center gap-3 p-4">
              <PersonAvatar person={user} className="h-9 w-9" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {user.name}
                  {isSelf && <span className="text-muted-foreground font-normal"> (you)</span>}
                </p>
                <p className="text-muted-foreground truncate text-xs">{user.email}</p>
              </div>
              {canChange ? (
                <>
                  <RoleSelect
                    label={`Role of ${user.name}`}
                    value={role}
                    withOwner={ownRole === Role.OWNER}
                    onChange={(next) => setRole.mutate({ id, role: next })}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${user.name}`}
                    onClick={() => setRemoving(member)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </>
              ) : (
                <Badge variant="secondary" className="capitalize">
                  {role}
                </Badge>
              )}
            </div>
          );
        })}
      </Card>

      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.user.name}?`}
          text="They lose access at once and are unassigned from their tasks."
          action="Remove"
          onConfirm={() => remove.mutate(removing.id)}
          close={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

function Invites() {
  const { path, key } = useWorkspace();
  const [role, setRole] = useState<Role>(Role.MEMBER);
  const { data: invites = [] } = useQuery({
    queryKey: key('invites'),
    queryFn: () => api.get<InviteDto[]>(`${path}/invites`),
  });
  const refresh = [key('invites')];
  const invite = useAction(
    (input: { email: string; role: Role }) => api.post(`${path}/invites`, input),
    { refresh, onSuccess: () => toast.success('Invited') },
  );
  const revoke = useAction((id: string) => api.delete(`${path}/invites/${id}`), { refresh });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = String(new FormData(form).get('email'));
    invite.mutate({ email, role }, { onSuccess: () => form.reset() });
  }

  return (
    <Card className="space-y-4 p-4 sm:p-6">
      <h2 className="text-lg font-semibold">Invite someone</h2>
      <form onSubmit={submit} className="flex flex-wrap gap-2">
        <Input
          type="email"
          name="email"
          required
          aria-label="Email address"
          placeholder="name@example.com"
          className="min-w-48 flex-1"
        />
        <RoleSelect label="Role" value={role} onChange={setRole} />
        <Button type="submit" disabled={invite.isPending}>
          <UserPlus className="h-4 w-4" />
          Invite
        </Button>
      </form>
      <p className="text-muted-foreground text-xs">
        They accept by signing in with this address, once it is verified by a magic link, Google or
        GitHub.
      </p>
      {invites.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {invites.map((open) => (
            <li key={open.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{open.email}</span>
              <span className="text-muted-foreground text-xs capitalize">{open.role}, pending</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label={`Revoke the invite for ${open.email}`}
                onClick={() => revoke.mutate(open.id)}
              >
                <X className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function RoleSelect({
  label,
  value,
  withOwner,
  onChange,
}: {
  label: string;
  value: Role;
  withOwner?: boolean;
  onChange: (role: Role) => void;
}) {
  const roles = Object.values(Role).filter((role) => withOwner || role !== Role.OWNER);
  return (
    <Select value={value} onValueChange={(role) => onChange(role as Role)}>
      <SelectTrigger className="w-32 capitalize" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {roles.map((role) => (
          <SelectItem key={role} value={role} className="capitalize">
            {role}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
