'use client';

import type { ColumnDto, Priority, TaskCardDto } from '@notch/shared/types';
import { useState, type FormEvent } from 'react';
import { PRIORITIES } from '@/components/priority';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAction, useWorkspace } from '@/hooks/use-workspace';
import { api } from '@/lib/api';

export function AddTaskDialog({
  column,
  boardId,
  close,
}: {
  column: ColumnDto;
  boardId: string;
  close: () => void;
}) {
  const { path, key } = useWorkspace();
  const [priority, setPriority] = useState<Priority>('medium');
  const create = useAction((input: object) => api.post<TaskCardDto>(`${path}/tasks`, input), {
    refresh: [key('board', boardId), key('projects')],
    onSuccess: close,
    onError: () => undefined, // shown in the form
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    create.mutate({ ...form, priority, columnId: column.id });
  }

  return (
    <Dialog open onOpenChange={close}>
      <DialogContent data-testid="add-task-dialog">
        <DialogHeader>
          <DialogTitle>New task</DialogTitle>
          <DialogDescription>It goes to the end of “{column.name}”.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="task-title" className="text-sm font-medium">
              Title
            </label>
            <Input id="task-title" name="title" required maxLength={200} autoFocus />
          </div>
          <div className="space-y-2">
            <label htmlFor="task-description" className="text-sm font-medium">
              Description
            </label>
            <textarea
              id="task-description"
              name="description"
              maxLength={10000}
              rows={3}
              className="border-input w-full rounded-md border bg-transparent px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="task-priority" className="text-sm font-medium">
              Priority
            </label>
            <Select value={priority} onValueChange={(v) => setPriority(v as Priority)}>
              <SelectTrigger id="task-priority">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(PRIORITIES).map(([value, { label }]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {create.error && (
            <p role="alert" className="text-destructive text-sm">
              {create.error.message}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending} data-testid="add-task-submit">
              Create task
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
