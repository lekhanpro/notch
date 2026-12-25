'use client';

import { useQuery } from '@tanstack/react-query';
import type { NotificationDto } from '@notch/shared/types';
import { Bell, CheckCheck, MessageSquare, UserPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAction, useWorkspace } from '@/hooks/use-workspace';
import { api } from '@/lib/api';
import { cn, formatRelativeTime } from '@/lib/utils';

const ICONS = { task_assigned: UserPlus, task_commented: MessageSquare };

export function NotificationCenter() {
  const router = useRouter();
  const { path, key, slug } = useWorkspace();
  const [open, setOpen] = useState(false);

  const { data: unread } = useQuery({
    queryKey: key('notifications', 'unread'),
    queryFn: () => api.get<{ count: number }>(`${path}/notifications/unread-count`),
  });
  const { data: notifications, error } = useQuery({
    queryKey: key('notifications', 'list'),
    queryFn: () => api.get<NotificationDto[]>(`${path}/notifications`),
    enabled: open,
  });
  const markRead = useAction(
    (id?: string) =>
      api.patch(id ? `${path}/notifications/${id}/read` : `${path}/notifications/read-all`),
    { refresh: [key('notifications')] },
  );
  const count = unread?.count ?? 0;

  function select(notification: NotificationDto) {
    if (!notification.readAt) markRead.mutate(notification.id);
    if (!notification.boardId) return;
    setOpen(false);
    router.push(`/${slug}/boards/${notification.boardId}?task=${notification.entityId}`);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={count > 0 ? `Notifications, ${count} unread` : 'Notifications'}
          data-testid="notif-open-panel"
        >
          <Bell className="h-4 w-4" />
          {count > 0 && (
            <span
              className="bg-destructive text-destructive-foreground absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-0.5 text-[10px] font-bold"
              data-testid="notif-badge-count"
            >
              {count > 9 ? '9+' : count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-[calc(100vw-1rem)] p-0">
        <div className="flex h-12 items-center justify-between border-b px-4">
          <h2 className="text-sm font-semibold">Notifications</h2>
          {count > 0 && (
            <Button variant="ghost" size="sm" onClick={() => markRead.mutate(undefined)}>
              <CheckCheck className="h-3 w-3" />
              Mark all read
            </Button>
          )}
        </div>
        <div className="max-h-80 overflow-y-auto">
          {error && <p className="p-6 text-center text-sm">{error.message}</p>}
          {notifications?.length === 0 && (
            <p className="text-muted-foreground p-8 text-center text-sm">
              You will hear about tasks assigned to you and comments on your tasks.
            </p>
          )}
          {notifications?.map((notification) => {
            const Icon = ICONS[notification.type];
            return (
              <button
                key={notification.id}
                onClick={() => select(notification)}
                className={cn(
                  'hover:bg-accent flex w-full gap-3 border-b px-4 py-3 text-left last:border-b-0',
                  !notification.readAt && 'bg-accent/40',
                )}
              >
                <Icon
                  className={cn(
                    'mt-0.5 h-4 w-4 shrink-0',
                    notification.readAt ? 'text-muted-foreground' : 'text-primary',
                  )}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">
                    {notification.title}
                    {!notification.readAt && <span className="sr-only"> (unread)</span>}
                  </span>
                  <span className="text-muted-foreground line-clamp-2 block text-xs">
                    {notification.body}
                  </span>
                  <span className="text-muted-foreground mt-1 block text-xs">
                    {formatRelativeTime(notification.createdAt)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
