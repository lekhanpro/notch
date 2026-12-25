'use client';

import { Draggable, Droppable } from '@hello-pangea/dnd';
import type { ColumnDto } from '@notch/shared/types';
import { GripVertical, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useWorkspace } from '@/hooks/use-workspace';
import { cn } from '@/lib/utils';
import { TaskCard } from './task-card';

interface Props {
  column: ColumnDto;
  index: number;
  onAddTask: () => void;
  onOpenTask: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onDeleteColumn: () => void;
}

export function BoardColumn({
  column,
  index,
  onAddTask,
  onOpenTask,
  onDeleteTask,
  onDeleteColumn,
}: Props) {
  const { can } = useWorkspace();
  const { name, tasks, wipLimit } = column;
  const full = wipLimit !== null && tasks.length >= wipLimit;

  return (
    <Draggable draggableId={column.id} index={index} isDragDisabled={!can('board:manage')}>
      {(provided, snapshot) => (
        <section
          ref={provided.innerRef}
          {...provided.draggableProps}
          aria-label={name}
          className={cn(
            'bg-card/60 flex max-h-full w-72 shrink-0 flex-col self-start rounded-xl border',
            snapshot.isDragging && 'ring-primary/30 shadow-lg ring-2',
          )}
          data-testid="kanban-column"
        >
          <div className="flex items-center justify-between gap-1 px-3 py-2">
            {can('board:manage') && (
              <span
                {...provided.dragHandleProps}
                aria-label={`Move column ${name}`}
                className="text-muted-foreground/60 hover:text-foreground -ml-1.5"
              >
                <GripVertical className="h-4 w-4" />
              </span>
            )}
            <h2 className="flex min-w-0 flex-1 items-center gap-2 py-1 text-sm font-semibold">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: column.color ?? '#94a3b8' }}
              />
              <span className="truncate">{name}</span>
              <span
                className={cn(
                  'bg-muted text-muted-foreground rounded-full px-1.5 py-0.5 text-xs font-medium',
                  full && 'bg-amber-500/15 text-amber-800 dark:text-amber-400',
                )}
              >
                {wipLimit === null ? tasks.length : `${tasks.length}/${wipLimit}`}
              </span>
            </h2>
            {can('task:create') && (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={onAddTask}
                aria-label={`Add task to ${name}`}
              >
                <Plus className="h-4 w-4" />
              </Button>
            )}
            {can('board:manage') && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    aria-label={`Options for ${name}`}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={onDeleteColumn} disabled={tasks.length > 0}>
                    <Trash2 className="mr-2 h-4 w-4" />
                    {tasks.length > 0 ? 'Only empty columns can be deleted' : 'Delete column'}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>

          <Droppable droppableId={column.id} type="CARD">
            {(dropProvided, dropSnapshot) => (
              <div
                ref={dropProvided.innerRef}
                {...dropProvided.droppableProps}
                className={cn(
                  'min-h-24 flex-1 overflow-y-auto rounded-b-xl px-2 pb-1',
                  dropSnapshot.isDraggingOver && 'bg-accent/50',
                )}
              >
                {tasks.map((task, taskIndex) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    index={taskIndex}
                    onOpen={() => onOpenTask(task.id)}
                    onDelete={() => onDeleteTask(task.id)}
                  />
                ))}
                {dropProvided.placeholder}
                {tasks.length === 0 && !dropSnapshot.isDraggingOver && (
                  <p className="text-muted-foreground rounded-lg border border-dashed py-6 text-center text-xs">
                    No tasks
                  </p>
                )}
              </div>
            )}
          </Droppable>
        </section>
      )}
    </Draggable>
  );
}
