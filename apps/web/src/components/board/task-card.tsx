'use client';

import { Draggable } from '@hello-pangea/dnd';
import type { TaskCardDto } from '@notch/shared/types';
import { format, isPast, isToday, isTomorrow } from 'date-fns';
import { Calendar, CheckSquare, MessageSquare, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PersonAvatar } from '@/components/person';
import { PriorityBadge } from '@/components/priority';
import { Button } from '@/components/ui/button';
import { useWorkspace } from '@/hooks/use-workspace';
import { cn } from '@/lib/utils';

interface Props {
  task: TaskCardDto;
  index: number;
  onOpen: () => void;
  onDelete: () => void;
}

export function TaskCard({ task, index, onOpen, onDelete }: Props) {
  const { can } = useWorkspace();
  const [confirming, setConfirming] = useState(false);
  const due = task.dueDate ? dueLabel(new Date(task.dueDate), task.status === 'done') : null;

  return (
    <Draggable draggableId={task.id} index={index} isDragDisabled={!can('task:update')}>
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          onClick={onOpen}
          // Space lifts the card for dragging, so Enter opens it.
          onKeyDown={(event) => {
            if (event.key === 'Enter' && event.target === event.currentTarget) onOpen();
          }}
          className={cn(
            'group bg-card hover:border-primary/40 mb-2 cursor-pointer rounded-lg border p-3 shadow-sm',
            snapshot.isDragging && 'ring-primary/30 shadow-lg ring-2',
          )}
          data-testid="kanban-card"
        >
          {task.labels.length > 0 && (
            <ul className="mb-2 flex flex-wrap gap-1" aria-label="Labels">
              {task.labels.map((label) => (
                <li
                  key={label.id}
                  className="flex items-center gap-1 rounded-full border px-1.5 text-[10px]"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: label.color }}
                  />
                  {label.name}
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm leading-snug font-medium break-words">{task.title}</p>

          <div className="text-muted-foreground mt-2 flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {task.priority !== 'none' && (
              <PriorityBadge priority={task.priority} className="px-1.5 text-[10px]" />
            )}
            {due && (
              <span className={cn('flex items-center gap-1', due.overdue && 'text-destructive')}>
                <Calendar className="h-3 w-3" />
                {due.text}
              </span>
            )}
            {task.subtaskCount > 0 && (
              <span className="flex items-center gap-1" title="Subtasks done">
                <CheckSquare className="h-3 w-3" />
                {task.subtaskCompleted}/{task.subtaskCount}
              </span>
            )}
            {task.commentCount > 0 && (
              <span className="flex items-center gap-1" title="Comments">
                <MessageSquare className="h-3 w-3" />
                {task.commentCount}
              </span>
            )}
            <span className="ml-auto flex items-center gap-1">
              {can('task:delete') && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  aria-label={`Delete ${task.title}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    setConfirming(true);
                  }}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              )}
              {task.assignee && <PersonAvatar person={task.assignee} className="h-6 w-6" />}
            </span>
          </div>
          {confirming && (
            // Clicks inside the dialog bubble through React to the card.
            <div onClick={(event) => event.stopPropagation()}>
              <ConfirmDialog
                title={`Delete "${task.title}"?`}
                text="Its subtasks and comments are deleted too."
                action="Delete task"
                onConfirm={onDelete}
                close={() => setConfirming(false)}
              />
            </div>
          )}
        </div>
      )}
    </Draggable>
  );
}

function dueLabel(date: Date, done: boolean): { text: string; overdue: boolean } {
  if (isToday(date)) return { text: 'Today', overdue: false };
  if (isTomorrow(date)) return { text: 'Tomorrow', overdue: false };
  const day = format(date, 'MMM d');
  return isPast(date) && !done
    ? { text: `Overdue: ${day}`, overdue: true }
    : { text: day, overdue: false };
}
