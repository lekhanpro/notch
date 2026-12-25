'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import type { AskDto, SearchHitDto } from '@notch/shared/types';
import { Command } from 'cmdk';
import {
  CheckSquare,
  Columns3,
  FolderKanban,
  LayoutDashboard,
  Loader2,
  MessageSquare,
  Search,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useProjects, useWorkspace } from '@/hooks/use-workspace';
import { api } from '@/lib/api';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: Props) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key === 'k') {
        event.preventDefault();
        onOpenChange(!open);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[10%] translate-y-0 gap-0 p-0" data-testid="cmd-palette-dialog">
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">
          Find pages, boards, tasks and comments, or ask a question
        </DialogDescription>
        <Palette close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Palette({ close }: { close: () => void }) {
  const router = useRouter();
  const { slug, path, key, can } = useWorkspace();
  const { data: projects = [] } = useProjects();
  const [input, setInput] = useState('');
  const query = useDebounced(input.trim(), 250);
  const searches = query.length >= 2 && can('ai:read');

  const { data: hits = [], isFetching } = useQuery({
    queryKey: key('search', query),
    queryFn: () =>
      api.get<SearchHitDto[]>(`${path}/ai/search?limit=8&q=${encodeURIComponent(query)}`),
    enabled: searches,
  });
  const ask = useMutation({
    mutationFn: (question: string) => api.post<AskDto>(`${path}/ai/ask`, { query: question }),
  });

  const matches = (label: string) => label.toLowerCase().includes(input.trim().toLowerCase());
  const go = (href: string) => {
    close();
    router.push(href);
  };
  const openTask = (hit: SearchHitDto) => go(`/${slug}/boards/${hit.boardId}?task=${hit.taskId}`);

  const pages = [
    { label: 'Dashboard', href: `/${slug}`, icon: LayoutDashboard },
    { label: 'Projects', href: `/${slug}/projects`, icon: FolderKanban },
    ...projects.flatMap((project) =>
      project.boards.map((board) => ({
        label: board.name,
        detail: project.name,
        href: `/${slug}/boards/${board.id}`,
        icon: Columns3,
      })),
    ),
  ].filter((page) => matches(page.label));
  const sources = ask.data?.sources ?? [];

  return (
    <Command shouldFilter={false} label="Search" className="min-w-0">
      <div className="flex items-center border-b px-3 pr-10">
        <Search className="text-muted-foreground mr-2 h-4 w-4 shrink-0" />
        <Command.Input
          value={input}
          onValueChange={(value) => {
            setInput(value);
            ask.reset();
          }}
          placeholder="Search or ask…"
          className="placeholder:text-muted-foreground h-12 flex-1 bg-transparent text-sm outline-none"
          data-testid="cmd-palette-input"
        />
        {(isFetching || ask.isPending) && <Loader2 className="h-4 w-4 animate-spin" />}
      </div>

      <Command.List className="max-h-[60dvh] overflow-y-auto p-2">
        {ask.data ? (
          <div data-testid="ask-answer">
            <p className="p-2 text-sm whitespace-pre-wrap">
              {ask.data.answer ??
                (sources.length > 0
                  ? 'No AI model is set up on this server. These items match your question:'
                  : 'Nothing in this workspace matches your question.')}
            </p>
            <Command.Group heading={sources.length > 0 ? 'Sources' : undefined} className={GROUP}>
              {sources.map((hit, i) => (
                <Item
                  key={hit.entityId}
                  value={hit.entityId}
                  icon={hit.entityType === 'task' ? CheckSquare : MessageSquare}
                  label={`[${i + 1}] ${hit.content}`}
                  onSelect={() => openTask(hit)}
                />
              ))}
            </Command.Group>
          </div>
        ) : (
          <>
            <Command.Empty className="text-muted-foreground py-6 text-center text-sm">
              Nothing found
            </Command.Empty>
            {searches && hits.length > 0 && (
              <Command.Group heading="Tasks and comments" className={GROUP}>
                {hits.map((hit) => (
                  <Item
                    key={hit.entityId}
                    value={hit.entityId}
                    icon={hit.entityType === 'task' ? CheckSquare : MessageSquare}
                    label={hit.content}
                    onSelect={() => openTask(hit)}
                  />
                ))}
              </Command.Group>
            )}
            {pages.length > 0 && (
              <Command.Group heading="Go to" className={GROUP}>
                {pages.map((page) => (
                  <Item
                    key={page.href}
                    value={page.href}
                    {...page}
                    onSelect={() => go(page.href)}
                  />
                ))}
              </Command.Group>
            )}
            {query.length >= 2 && can('ai:create') && (
              <Command.Group heading="Ask" className={GROUP}>
                <Item
                  value="ask"
                  icon={Sparkles}
                  label={`Ask: ${query}`}
                  onSelect={() => ask.mutate(query)}
                />
              </Command.Group>
            )}
          </>
        )}
        {ask.error && (
          <p role="alert" className="text-destructive p-2 text-sm">
            {ask.error.message}
          </p>
        )}
      </Command.List>
    </Command>
  );
}

const GROUP =
  '[&_[cmdk-group-heading]]:text-muted-foreground px-1 py-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold';

function Item({
  value,
  icon: Icon,
  label,
  detail,
  onSelect,
}: {
  value: string;
  icon: LucideIcon;
  label: string;
  detail?: string;
  onSelect: () => void;
}) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="aria-selected:bg-accent aria-selected:text-accent-foreground flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 text-sm outline-none"
    >
      <Icon className="text-muted-foreground h-4 w-4 shrink-0" />
      <span className="truncate">{label}</span>
      {detail && <span className="text-muted-foreground truncate text-xs">{detail}</span>}
    </Command.Item>
  );
}

function useDebounced(value: string, ms: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}
