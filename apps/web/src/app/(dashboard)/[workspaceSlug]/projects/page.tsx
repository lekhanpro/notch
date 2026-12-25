'use client';

import { createProjectSchema } from '@notch/shared/validation';
import type { ProjectDto } from '@notch/shared/types';
import { Columns3, FolderKanban, MoreHorizontal, Plus, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { LoadError, LoadingCards, PageHeader } from '@/components/status';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { useAction, useProjects, useWorkspace } from '@/hooks/use-workspace';
import { api } from '@/lib/api';

const COLORS = {
  Purple: '#6d5ce7',
  Green: '#00b894',
  Orange: '#e17055',
  Yellow: '#fdcb6e',
  Blue: '#0984e3',
  Pink: '#e84393',
  Teal: '#00cec9',
};

export default function ProjectsPage() {
  const { path, key, can } = useWorkspace();
  const { data: projects, error, refetch } = useProjects();
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [boardFor, setBoardFor] = useState<ProjectDto | null>(null);
  const [deleting, setDeleting] = useState<ProjectDto | null>(null);
  const remove = useAction((id: string) => api.delete(`${path}/projects/${id}`), {
    refresh: [key('projects')],
    onSuccess: () => toast.success('Project deleted'),
  });

  if (error) return <LoadError error={error} retry={refetch} />;
  const shown = projects?.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-6 p-4 sm:p-6" data-testid="project-list">
      <PageHeader title="Projects" text="Every project has its own boards.">
        {can('project:create') && (
          <Button onClick={() => setCreating(true)} data-testid="project-create">
            <Plus className="h-4 w-4" />
            New project
          </Button>
        )}
      </PageHeader>

      {!!projects?.length && (
        <div className="relative max-w-sm">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2" />
          <Input
            type="search"
            placeholder="Search projects…"
            aria-label="Search projects"
            className="pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}

      {!shown && <LoadingCards />}
      {shown?.length === 0 && (
        <div className="flex flex-col items-center rounded-xl border border-dashed py-16 text-center">
          <FolderKanban className="text-muted-foreground/50 mb-4 h-12 w-12" />
          <h2 className="text-lg font-semibold">
            {search ? 'No project matches' : 'No projects yet'}
          </h2>
          <p className="text-muted-foreground text-sm">
            {search ? 'Try another name.' : 'Create one to plan work on a board.'}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {shown?.map((project) => (
          <ProjectCard
            key={project.id}
            project={project}
            onNewBoard={() => setBoardFor(project)}
            onDelete={() => setDeleting(project)}
          />
        ))}
      </div>

      {creating && <ProjectDialog close={() => setCreating(false)} />}
      {boardFor && <BoardDialog project={boardFor} close={() => setBoardFor(null)} />}
      {deleting && (
        <ConfirmDialog
          title={`Delete "${deleting.name}"?`}
          text="Its boards and tasks are deleted too."
          action="Delete project"
          onConfirm={() => remove.mutate(deleting.id)}
          close={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

function ProjectCard({
  project,
  onNewBoard,
  onDelete,
}: {
  project: ProjectDto;
  onNewBoard: () => void;
  onDelete: () => void;
}) {
  const { slug, can } = useWorkspace();
  const { taskCount, completedTasks } = project;
  const progress = taskCount > 0 ? Math.round((completedTasks / taskCount) * 100) : 0;

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-semibold">
            <span
              className="h-3 w-3 shrink-0 rounded-sm"
              style={{ backgroundColor: project.color }}
            />
            <span className="truncate">{project.name}</span>
          </h2>
          {project.description && (
            <p className="text-muted-foreground mt-1 line-clamp-2 text-sm">{project.description}</p>
          )}
        </div>
        {can('project:delete') && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0"
                aria-label={`Options for ${project.name}`}
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onDelete} className="text-destructive">
                <Trash2 className="mr-2 h-4 w-4" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <div className="text-muted-foreground text-xs">
        <div className="mb-1 flex justify-between">
          <span>
            {completedTasks} of {taskCount} tasks done
          </span>
          <span>{progress}%</span>
        </div>
        <div className="bg-muted h-1.5 rounded-full">
          <div
            className="h-1.5 rounded-full"
            style={{ width: `${progress}%`, backgroundColor: project.color }}
          />
        </div>
      </div>

      <div className="mt-auto space-y-1">
        {project.boards.map((board) => (
          <Link
            key={board.id}
            href={`/${slug}/boards/${board.id}`}
            className="hover:bg-accent flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
          >
            <Columns3 className="text-muted-foreground h-4 w-4 shrink-0" />
            <span className="truncate">{board.name}</span>
          </Link>
        ))}
        {can('board:create') && (
          <Button variant="ghost" size="sm" className="w-full justify-start" onClick={onNewBoard}>
            <Plus className="h-4 w-4" />
            New board
          </Button>
        )}
      </div>
    </Card>
  );
}

function ProjectDialog({ close }: { close: () => void }) {
  const { path, key } = useWorkspace();
  const [color, setColor] = useState(COLORS.Purple);
  const [invalid, setInvalid] = useState('');
  const create = useAction((input: unknown) => api.post<ProjectDto>(`${path}/projects`, input), {
    refresh: [key('projects')],
    onSuccess: close,
    onError: (e) => setInvalid(e.message),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const input = createProjectSchema.safeParse({ ...form, color });
    if (input.success) create.mutate(input.data);
    else setInvalid(input.error.issues[0]?.message ?? 'Check the form');
  }

  return (
    <Dialog open onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>A project groups the boards of one piece of work.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="project-name" className="text-sm font-medium">
              Name
            </label>
            <Input id="project-name" name="name" required maxLength={100} autoFocus />
          </div>
          <div className="space-y-2">
            <label htmlFor="project-description" className="text-sm font-medium">
              Description
            </label>
            <Input id="project-description" name="description" maxLength={500} />
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Color</legend>
            <div className="flex gap-2">
              {Object.entries(COLORS).map(([name, value]) => (
                <input
                  key={value}
                  type="radio"
                  name="color"
                  aria-label={name}
                  checked={color === value}
                  onChange={() => setColor(value)}
                  className="checked:ring-foreground ring-offset-card h-7 w-7 cursor-pointer appearance-none rounded-full ring-offset-2 checked:ring-2"
                  style={{ backgroundColor: value }}
                />
              ))}
            </div>
          </fieldset>
          <FormFooter error={invalid} pending={create.isPending} close={close} />
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BoardDialog({ project, close }: { project: ProjectDto; close: () => void }) {
  const router = useRouter();
  const { path, key, slug } = useWorkspace();
  const create = useAction(
    (name: string) => api.post<{ id: string }>(`${path}/boards`, { projectId: project.id, name }),
    {
      refresh: [key('projects')],
      onSuccess: (board) => router.push(`/${slug}/boards/${board.id}`),
      onError: () => undefined, // shown in the form
    },
  );

  return (
    <Dialog open onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New board in {project.name}</DialogTitle>
          <DialogDescription>
            It starts with the columns To Do, In Progress, In Review and Done.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate(String(new FormData(event.currentTarget).get('name')));
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <label htmlFor="board-name" className="text-sm font-medium">
              Name
            </label>
            <Input id="board-name" name="name" required maxLength={100} autoFocus />
          </div>
          <FormFooter error={create.error?.message} pending={create.isPending} close={close} />
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FormFooter({
  error,
  pending,
  close,
}: {
  error?: string;
  pending: boolean;
  close: () => void;
}) {
  return (
    <>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          Create
        </Button>
      </DialogFooter>
    </>
  );
}
