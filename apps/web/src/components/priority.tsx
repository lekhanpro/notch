import type { Priority, TaskStatus } from '@notch/shared/types';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export const PRIORITIES: Record<Priority, { label: string; className: string }> = {
  urgent: { label: 'Urgent', className: 'bg-red-500/15 text-red-700 dark:text-red-400' },
  high: { label: 'High', className: 'bg-orange-500/15 text-orange-700 dark:text-orange-400' },
  medium: { label: 'Medium', className: 'bg-amber-500/15 text-amber-800 dark:text-amber-400' },
  low: { label: 'Low', className: 'bg-blue-500/15 text-blue-700 dark:text-blue-400' },
  none: { label: 'No priority', className: 'bg-muted text-muted-foreground' },
};

export const STATUSES: Record<TaskStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  in_review: 'In Review',
  done: 'Done',
  cancelled: 'Cancelled',
};

export function PriorityBadge({ priority, className }: { priority: Priority; className?: string }) {
  const { label, className: color } = PRIORITIES[priority];
  return (
    <Badge variant="secondary" className={cn(color, className)}>
      {label}
    </Badge>
  );
}
