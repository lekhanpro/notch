'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { UserPlus, MoreHorizontal, Mail } from 'lucide-react';

interface Member {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: 'owner' | 'admin' | 'member' | 'guest';
}

const MOCK_MEMBERS: Member[] = [
  { id: '1', name: 'Workspace Owner', email: 'owner@example.com', avatarUrl: null, role: 'owner' },
  { id: '2', name: 'Admin User', email: 'admin@example.com', avatarUrl: null, role: 'admin' },
  { id: '3', name: 'Team Member', email: 'member@example.com', avatarUrl: null, role: 'member' },
];

const ROLE_COLORS: Record<string, string> = {
  owner: 'bg-amber-500/10 text-amber-500',
  admin: 'bg-blue-500/10 text-blue-500',
  member: 'bg-green-500/10 text-green-500',
  guest: 'bg-gray-500/10 text-gray-500',
};

export default function MembersPage() {
  const [inviteEmail, setInviteEmail] = useState('');
  const [members] = useState<Member[]>(MOCK_MEMBERS);

  const handleInvite = () => {
    if (!inviteEmail) return;
    // API call to invite member
    setInviteEmail('');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8 p-6">
      <div>
        <h1 className="text-2xl font-bold">Members</h1>
        <p className="text-muted-foreground">Manage workspace members and their roles.</p>
      </div>

      <Card className="p-6">
        <h2 className="mb-4 text-lg font-semibold">Invite Member</h2>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Mail className="text-muted-foreground absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
            <Input
              placeholder="Email address"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              className="pl-10"
            />
          </div>
          <Button onClick={handleInvite}>
            <UserPlus className="mr-2 h-4 w-4" />
            Invite
          </Button>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="mb-4 text-lg font-semibold">
          Members ({members.length})
        </h2>
        <div className="space-y-3">
          {members.map((member) => (
            <div
              key={member.id}
              className="flex items-center justify-between rounded-lg border p-3"
            >
              <div className="flex items-center gap-3">
                <Avatar className="h-10 w-10">
                  <AvatarImage src={member.avatarUrl ?? undefined} />
                  <AvatarFallback>{member.name.charAt(0).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div>
                  <p className="font-medium">{member.name}</p>
                  <p className="text-muted-foreground text-sm">{member.email}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge className={ROLE_COLORS[member.role]}>{member.role}</Badge>
                {member.role !== 'owner' && (
                  <Button variant="ghost" size="sm">
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
