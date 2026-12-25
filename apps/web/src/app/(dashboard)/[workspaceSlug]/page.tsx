'use client';

import { useQuery } from '@tanstack/react-query';
import type { AuditLogDto, WorkspaceOverviewDto } from '@notch/shared/types';
import { CheckCircle2, Clock, FolderKanban, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { PersonAvatar } from '@/components/person';
import { PriorityBadge, STATUSES } from '@/components/priority';
import { LoadError, LoadingCards, PageHeader } from '@/components/status';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useWorkspace } from '@/hooks/use-workspace';
import { api } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';

export default function OverviewPage() {
  const { name, path, key, slug, plan, can } = useWorkspace();
  const { data, error, refetch } = useQuery({
    queryKey: key('overview'),
    queryFn: () => api.get<WorkspaceOverviewDto>(`${path}/overview`),
    // Tasks change elsewhere all the time.
    refetchOnMount: 'always',
  });
  const showActivity = can('audit:read') && plan !== 'free';
  const { data: activity } = useQuery({
    queryKey: key('audit'),
    queryFn: () => api.get<AuditLogDto[]>(`${path}/audit?limit=8`),
    enabled: showActivity,
    refetchOnMount: 'always',
  });

  if (error) return <LoadError error={error} retry={refetch} />;

  const stats = data && [
    { label: 'Tasks', value: data.counts.tasks, icon: CheckCircle2 },
    { label: 'In progress', value: data.counts.inProgress, icon: Clock },
    { label: 'Done in 7 days', value: data.counts.completedThisWeek, icon: TrendingUp },
    { label: 'Projects', value: data.counts.projects, icon: FolderKanban },
  ];

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <PageHeader title={name} text="What is happening across your workspace.">
        <Button asChild>
          <Link href={`/${slug}/projects`}>Open projects</Link>
        </Button>
      </PageHeader>

      {!stats && <LoadingCards />}
      {stats && (
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {stats.map(({ label, value, icon: Icon }) => (
            <Card key={label} className="p-4 sm:p-6">
              <dt className="text-muted-foreground flex items-center justify-between text-sm font-medium">
                {label}
                <Icon className="h-4 w-4" />
              </dt>
              <dd className="mt-2 text-2xl font-bold">{value}</dd>
            </Card>
          ))}
        </dl>
      )}

      {data && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-5">
          <Card className={showActivity ? 'lg:col-span-3' : 'lg:col-span-5'}>
            <CardHeader>
              <CardTitle className="text-base">Recently changed tasks</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {data.recentTasks.length === 0 && (
                <p className="text-muted-foreground px-6 pb-6 text-sm">
                  No tasks yet. Create a project and a board to add some.
                </p>
              )}
              {data.recentTasks.map((task) => (
                <Link
                  key={task.id}
                  href={`/${slug}/boards/${task.boardId}?task=${task.id}`}
                  className="hover:bg-accent/50 flex items-center gap-3 border-t px-4 py-3 sm:px-6"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{task.title}</span>
                    <span className="mt-1 flex items-center gap-2">
                      <PriorityBadge priority={task.priority} />
                      <span className="text-muted-foreground truncate text-xs">
                        {task.boardName}
                      </span>
                    </span>
                  </span>
                  <Badge variant="outline" className="shrink-0">
                    {STATUSES[task.status]}
                  </Badge>
                  {task.assignee && <PersonAvatar person={task.assignee} className="h-6 w-6" />}
                  <span className="text-muted-foreground hidden text-xs whitespace-nowrap sm:inline">
                    {formatRelativeTime(task.updatedAt)}
                  </span>
                </Link>
              ))}
            </CardContent>
          </Card>

          {showActivity && (
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Recent activity</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {activity?.length === 0 && (
                  <p className="text-muted-foreground text-sm">Nothing has happened yet.</p>
                )}
                {activity?.map((entry) => (
                  <div key={entry.id} className="flex gap-3">
                    <PersonAvatar person={entry.user} className="h-7 w-7" />
                    <div className="min-w-0">
                      <p className="text-sm">
                        <span className="font-medium">{entry.user.name}</span>{' '}
                        <span className="text-muted-foreground">{describe(entry)}</span>
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {formatRelativeTime(entry.timestamp)}
                      </p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function describe({ action, entityType, after }: AuditLogDto): string {
  if (entityType === 'ai') return 'asked a question';
  const title = after?.['title'] ?? after?.['name'];
  const kind = entityType.replace('_', ' ');
  return `${action} ${kind}${typeof title === 'string' ? ` "${title}"` : ''}`;
}
