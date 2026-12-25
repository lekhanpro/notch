'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { BoardDto, PresenceDto } from '@notch/shared/types';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { KanbanBoard } from '@/components/board/kanban-board';
import { PersonAvatar } from '@/components/person';
import { LoadError, LoadingCards } from '@/components/status';
import { TaskDetailSheet } from '@/components/task/task-detail-sheet';
import { useWorkspace } from '@/hooks/use-workspace';
import { api } from '@/lib/api';
import { useSocket } from '@/providers/socket-provider';

export default function BoardPage() {
  return (
    <Suspense>
      <Board />
    </Suspense>
  );
}

function Board() {
  const { boardId } = useParams<{ boardId: string }>();
  const router = useRouter();
  const taskId = useSearchParams().get('task');
  const { path, key, slug } = useWorkspace();
  const people = useLiveBoard(boardId);
  const {
    data: board,
    error,
    refetch,
  } = useQuery({
    queryKey: key('board', boardId),
    queryFn: () => api.get<BoardDto>(`${path}/boards/${boardId}`),
  });

  if (error) return <LoadError error={error} retry={refetch} />;
  if (!board) {
    return (
      <div className="p-6">
        <LoadingCards />
      </div>
    );
  }

  const openTask = (id: string | null) =>
    router.push(`/${slug}/boards/${boardId}${id ? `?task=${id}` : ''}`, { scroll: false });

  return (
    <div className="flex h-full flex-col" data-testid="board-page">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold" data-testid="board-title">
            {board.name}
          </h1>
          <p className="text-muted-foreground truncate text-xs">
            {[board.project.name, board.description].filter(Boolean).join(' · ')}
          </p>
        </div>
        <ul className="flex -space-x-2" aria-label="Viewing this board" data-testid="presence">
          {people.map((person) => (
            <li key={person.id}>
              <PersonAvatar person={person} className="border-background h-8 w-8 border-2" />
            </li>
          ))}
        </ul>
      </div>
      <div className="min-h-0 flex-1">
        <KanbanBoard board={board} onOpenTask={openTask} />
      </div>
      {taskId && (
        <TaskDetailSheet
          key={taskId}
          taskId={taskId}
          boardId={boardId}
          close={() => openTask(null)}
        />
      )}
    </div>
  );
}

/** Follows the board: refetches what others change and returns who is looking at it. */
function useLiveBoard(boardId: string): PresenceDto[] {
  const socket = useSocket();
  const queryClient = useQueryClient();
  const { id: workspaceId } = useWorkspace();
  const [people, setPeople] = useState<PresenceDto[]>([]);

  useEffect(() => {
    if (!socket) return;
    const onChange = ({ taskId }: { taskId?: string }) => {
      for (const queryKey of [
        [workspaceId, 'board', boardId],
        [workspaceId, 'projects'],
        ...(taskId ? [[workspaceId, 'task', taskId]] : []),
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    };
    socket.on('board:changed', onChange);
    socket.on('presence', setPeople);
    socket.emit('board:join', { workspaceId, boardId });
    return () => {
      socket.off('board:changed', onChange);
      socket.off('presence', setPeople);
      socket.emit('board:leave');
      setPeople([]);
    };
  }, [socket, queryClient, workspaceId, boardId]);

  return people;
}
