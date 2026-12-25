'use client';

import { useQuery } from '@tanstack/react-query';
import { canDeleteComment } from '@notch/shared/rbac';
import type { CommentDto, Priority, TaskDetailDto } from '@notch/shared/types';
import { X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PersonAvatar } from '@/components/person';
import { PRIORITIES, PriorityBadge, STATUSES } from '@/components/priority';
import { LoadError } from '@/components/status';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useSession } from '@/hooks/use-session';
import { useAction, useMembers, useWorkspace } from '@/hooks/use-workspace';
import { api } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import { useSocket } from '@/providers/socket-provider';

const UNASSIGNED = 'unassigned';

interface Props {
  taskId: string;
  boardId: string;
  close: () => void;
}

export function TaskDetailSheet({ taskId, boardId, close }: Props) {
  const { path, key } = useWorkspace();
  const {
    data: task,
    error,
    refetch,
  } = useQuery({
    queryKey: key('task', taskId),
    queryFn: () => api.get<TaskDetailDto>(`${path}/tasks/${taskId}`),
  });

  return (
    <Sheet open onOpenChange={close}>
      <SheetContent
        className="w-full overflow-y-auto sm:max-w-xl"
        data-testid="task-sheet"
        // Keep the title from being selected as soon as the sheet opens.
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <SheetTitle className="sr-only">{task?.title ?? 'Task'}</SheetTitle>
        <SheetDescription className="sr-only">Task details</SheetDescription>
        {error && <LoadError error={error} retry={refetch} />}
        {!task && !error && (
          <p role="status" className="text-muted-foreground p-6 text-sm">
            Loading…
          </p>
        )}
        {task && <Details task={task} boardId={boardId} />}
      </SheetContent>
    </Sheet>
  );
}

function Details({ task, boardId }: { task: TaskDetailDto; boardId: string }) {
  const { path, key, can } = useWorkspace();
  const { data: members = [] } = useMembers();
  const editable = can('task:update');
  const taskPath = `${path}/tasks/${task.id}`;
  const refresh = [key('task', task.id), key('board', boardId)];
  const update = useAction((input: object) => api.patch(taskPath, input), { refresh });
  const toggle = useAction(
    (s: { id: string; completed: boolean }) =>
      api.patch(`${taskPath}/subtasks/${s.id}`, { completed: s.completed }),
    { refresh },
  );
  const addSubtask = useAction((title: string) => api.post(`${taskPath}/subtasks`, { title }), {
    refresh,
  });
  const removeSubtask = useAction((id: string) => api.delete(`${taskPath}/subtasks/${id}`), {
    refresh,
  });
  const done = task.subtasks.filter((s) => s.completed).length;

  return (
    <div className="space-y-6 pt-4">
      {editable ? (
        <>
          <SavedField
            label="Title"
            value={task.title}
            required
            className="text-xl font-bold"
            maxLength={200}
            onSave={(title) => update.mutate({ title })}
          />
        </>
      ) : (
        <h2 className="text-xl font-bold">{task.title}</h2>
      )}

      <dl className="grid grid-cols-[7rem_1fr] items-center gap-x-3 gap-y-3 text-sm">
        <dt className="text-muted-foreground">Status</dt>
        <dd>
          <Badge variant="outline">{STATUSES[task.status]}</Badge>
        </dd>

        <dt className="text-muted-foreground">Assignee</dt>
        <dd>
          {can('task:assign') ? (
            <Select
              value={task.assignee?.id ?? UNASSIGNED}
              onValueChange={(id) => update.mutate({ assigneeId: id === UNASSIGNED ? null : id })}
            >
              <SelectTrigger className="h-8" aria-label="Assignee">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNASSIGNED}>Nobody</SelectItem>
                {members.map(({ user }) => (
                  <SelectItem key={user.id} value={user.id}>
                    {user.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            (task.assignee?.name ?? 'Nobody')
          )}
        </dd>

        <dt className="text-muted-foreground">Priority</dt>
        <dd>
          {editable ? (
            <Select
              value={task.priority}
              onValueChange={(priority) => update.mutate({ priority: priority as Priority })}
            >
              <SelectTrigger className="h-8" aria-label="Priority">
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
          ) : (
            <PriorityBadge priority={task.priority} />
          )}
        </dd>

        <dt className="text-muted-foreground">Due date</dt>
        <dd>
          <Input
            type="date"
            aria-label="Due date"
            className="h-8"
            disabled={!editable}
            value={task.dueDate ? toDateInput(new Date(task.dueDate)) : ''}
            onChange={(e) =>
              // Noon local time, so the day stays the same in nearby time zones.
              update.mutate({
                dueDate: e.target.value
                  ? new Date(`${e.target.value}T12:00:00`).toISOString()
                  : null,
              })
            }
          />
        </dd>

        <dt className="text-muted-foreground">Reporter</dt>
        <dd>{task.reporter.name}</dd>

        {task.labels.length > 0 && (
          <>
            <dt className="text-muted-foreground">Labels</dt>
            <dd className="flex flex-wrap gap-1">
              {task.labels.map((label) => (
                <Badge key={label.id} variant="outline" className="gap-1">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: label.color }} />
                  {label.name}
                </Badge>
              ))}
            </dd>
          </>
        )}
      </dl>

      <section className="space-y-2">
        <h3 className="font-semibold">Description</h3>
        {editable ? (
          <SavedField
            label="Description"
            value={task.description ?? ''}
            multiline
            maxLength={10000}
            className="text-sm"
            onSave={(description) => update.mutate({ description: description || null })}
          />
        ) : (
          <p className="text-sm whitespace-pre-wrap">{task.description || 'No description'}</p>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold">
          Subtasks{' '}
          <span className="text-muted-foreground text-sm font-normal">
            {done}/{task.subtasks.length}
          </span>
        </h3>
        <ul>
          {task.subtasks.map((subtask) => (
            <li key={subtask.id} className="group hover:bg-muted/50 flex items-center rounded">
              <label className="flex flex-1 items-center gap-2 p-1.5 text-sm">
                <input
                  type="checkbox"
                  className="accent-primary h-4 w-4"
                  checked={subtask.completed}
                  disabled={!editable}
                  onChange={(e) => toggle.mutate({ id: subtask.id, completed: e.target.checked })}
                />
                <span className={subtask.completed ? 'text-muted-foreground line-through' : ''}>
                  {subtask.title}
                </span>
              </label>
              {editable && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  aria-label={`Delete subtask ${subtask.title}`}
                  onClick={() => removeSubtask.mutate(subtask.id)}
                >
                  <X className="h-3 w-3" />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {editable && (
          <OneLineForm
            label="New subtask"
            action="Add"
            maxLength={200}
            onSubmit={(title) => addSubtask.mutateAsync(title)}
          />
        )}
      </section>

      <Comments task={task} refresh={refresh} />
    </div>
  );
}

function Comments({ task, refresh }: { task: TaskDetailDto; refresh: string[][] }) {
  const { path, can } = useWorkspace();
  const add = useAction(
    (input: { content: string; parentId?: string }) =>
      api.post(`${path}/comments`, { taskId: task.id, ...input }),
    { refresh },
  );
  const remove = useAction((id: string) => api.delete(`${path}/comments/${id}`), { refresh });
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const { typing, notifyTyping } = useTyping(task.id);
  const total = task.comments.reduce((sum, c) => sum + 1 + c.replies.length, 0);

  return (
    <section className="space-y-3">
      <h3 className="font-semibold">
        Comments <span className="text-muted-foreground text-sm font-normal">{total}</span>
      </h3>
      {task.comments.map((comment) => (
        <div key={comment.id} className="space-y-2 rounded-lg border p-3">
          <Comment comment={comment} onDelete={() => remove.mutate(comment.id)} />
          {comment.replies.map((reply) => (
            <div key={reply.id} className="ml-6 border-l pl-3">
              <Comment comment={reply} onDelete={() => remove.mutate(reply.id)} />
            </div>
          ))}
          {can('comment:create') &&
            (replyTo === comment.id ? (
              <OneLineForm
                label="Reply"
                action="Reply"
                maxLength={10000}
                autoFocus
                onTyping={notifyTyping}
                onSubmit={async (content) => {
                  await add.mutateAsync({ content, parentId: comment.id });
                  setReplyTo(null);
                }}
              />
            ) : (
              <button
                className="text-muted-foreground hover:text-foreground text-xs"
                onClick={() => setReplyTo(comment.id)}
              >
                Reply
              </button>
            ))}
        </div>
      ))}
      {can('comment:create') && (
        <OneLineForm
          label="Write a comment"
          action="Send"
          maxLength={10000}
          onTyping={notifyTyping}
          onSubmit={(content) => add.mutateAsync({ content })}
        />
      )}
      <p aria-live="polite" className="text-muted-foreground h-4 text-xs">
        {typing && `${typing} is typing…`}
      </p>
    </section>
  );
}

function Comment({ comment, onDelete }: { comment: CommentDto; onDelete: () => void }) {
  const { role } = useWorkspace();
  const { data: session } = useSession();
  const { author, content, createdAt, editedAt } = comment;
  return (
    <div>
      <div className="flex items-center gap-2">
        <PersonAvatar person={author} className="h-6 w-6" />
        <span className="text-sm font-medium">{author.name}</span>
        <span className="text-muted-foreground text-xs">
          {formatRelativeTime(createdAt)}
          {editedAt && ' (edited)'}
        </span>
        {canDeleteComment(role, author.id === session?.id) && (
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto h-6 w-6"
            aria-label={`Delete comment by ${author.name}`}
            onClick={onDelete}
          >
            <X className="h-3 w-3" />
          </Button>
        )}
      </div>
      <p className="mt-1 text-sm break-words whitespace-pre-wrap">{content}</p>
    </div>
  );
}

/** Who else is typing a comment on this task, and a way to say that we are. */
function useTyping(taskId: string) {
  const socket = useSocket();
  const [typing, setTyping] = useState<string | null>(null);
  const lastSent = useRef(0);

  useEffect(() => {
    if (!socket) return;
    let timer: ReturnType<typeof setTimeout>;
    const onTyping = (event: { taskId: string; typing: boolean; name: string }) => {
      if (event.taskId !== taskId) return;
      clearTimeout(timer);
      setTyping(event.typing ? event.name : null);
      timer = setTimeout(() => setTyping(null), 4000);
    };
    socket.on('typing', onTyping);
    return () => {
      clearTimeout(timer);
      socket.off('typing', onTyping);
    };
  }, [socket, taskId]);

  const notifyTyping = (typing: boolean) => {
    const now = Date.now();
    if (typing && now - lastSent.current < 2000) return;
    lastSent.current = typing ? now : 0;
    socket?.emit('typing', { taskId, typing });
  };
  return { typing, notifyTyping };
}

function OneLineForm({
  label,
  action,
  maxLength,
  autoFocus,
  onSubmit,
  onTyping,
}: {
  label: string;
  action: string;
  maxLength: number;
  autoFocus?: boolean;
  onSubmit: (value: string) => Promise<unknown>;
  onTyping?: (typing: boolean) => void;
}) {
  const [value, setValue] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!value.trim()) return;
    setPending(true);
    onTyping?.(false);
    try {
      await onSubmit(value.trim());
      setValue('');
    } catch {
      // The mutation already showed the error; the text stays for another try.
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex gap-2">
      <Input
        aria-label={label}
        placeholder={`${label}…`}
        value={value}
        maxLength={maxLength}
        autoFocus={autoFocus}
        onChange={(e) => {
          setValue(e.target.value);
          onTyping?.(e.target.value !== '');
        }}
      />
      <Button type="submit" variant="outline" disabled={!value.trim() || pending}>
        {action}
      </Button>
    </form>
  );
}

/** Saves when it loses focus. Shows changes by others unless it is being edited. */
function SavedField({
  label,
  value,
  onSave,
  multiline,
  required,
  className,
  maxLength,
}: {
  label: string;
  value: string;
  onSave: (value: string) => void;
  multiline?: boolean;
  required?: boolean;
  className?: string;
  maxLength: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const props = {
    'aria-label': label,
    maxLength,
    value: draft ?? value,
    placeholder: `${label}…`,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: () => {
      const next = draft?.trim();
      if (next !== undefined && next !== value && (next || !required)) onSave(next);
      setDraft(null);
    },
  };
  const style = `hover:border-input focus:border-input w-full rounded-md border border-transparent bg-transparent px-2 py-1.5 -mx-2 ${className ?? ''}`;
  return multiline ? (
    <textarea rows={4} {...props} className={`${style} border-input mx-0`} />
  ) : (
    <input
      {...props}
      className={style}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}

function toDateInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
