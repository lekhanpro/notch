'use client';

import { DragDropContext, Droppable, type DropResult } from '@hello-pangea/dnd';
import { useQueryClient } from '@tanstack/react-query';
import type { BoardDto, ColumnDto } from '@notch/shared/types';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAction, useWorkspace } from '@/hooks/use-workspace';
import { api } from '@/lib/api';
import { AddTaskDialog } from './add-task-dialog';
import { BoardColumn } from './board-column';

interface Props {
  board: BoardDto;
  onOpenTask: (taskId: string) => void;
}

/** Drag and drop shows its result at once; the refetch afterwards confirms or undoes it. */
export function KanbanBoard({ board, onOpenTask }: Props) {
  const queryClient = useQueryClient();
  const { path, key, can } = useWorkspace();
  const [addTo, setAddTo] = useState<ColumnDto | null>(null);
  const boardKey = key('board', board.id);
  const boardPath = `${path}/boards/${board.id}`;
  const refresh = [boardKey, key('projects')];

  const show = async (columns: ColumnDto[]) => {
    // A refetch that is already running would bring the old order back.
    await queryClient.cancelQueries({ queryKey: boardKey });
    queryClient.setQueryData(boardKey, { ...board, columns });
  };
  const moveTask = useAction(
    (move: { taskId: string; columnId: string; position: number }) =>
      api.post(`${path}/tasks/${move.taskId}/move`, move),
    { refresh },
  );
  const reorder = useAction(
    (columnIds: string[]) => api.post(`${boardPath}/columns/reorder`, { columnIds }),
    { refresh },
  );
  const deleteTask = useAction((id: string) => api.delete(`${path}/tasks/${id}`), { refresh });
  const deleteColumn = useAction((id: string) => api.delete(`${boardPath}/columns/${id}`), {
    refresh,
  });

  function onDragEnd({ source, destination, type, draggableId }: DropResult) {
    if (!destination) return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) {
      return;
    }
    if (type === 'COLUMN') {
      const columns = move(board.columns, source.index, board.columns, destination.index);
      void show(columns);
      reorder.mutate(columns.map((c) => c.id));
      return;
    }
    const from = board.columns.find((c) => c.id === source.droppableId);
    const to = board.columns.find((c) => c.id === destination.droppableId);
    if (!from || !to) return;
    const tasks = move(from.tasks, source.index, to.tasks, destination.index);
    void show(
      board.columns.map((column) => {
        if (column.id === to.id) return { ...column, tasks };
        if (column.id === from.id) {
          return { ...column, tasks: column.tasks.filter((t) => t.id !== draggableId) };
        }
        return column;
      }),
    );
    moveTask.mutate({ taskId: draggableId, columnId: to.id, position: destination.index });
  }

  return (
    <>
      <DragDropContext onDragEnd={onDragEnd}>
        <Droppable droppableId="board" direction="horizontal" type="COLUMN">
          {(provided) => (
            <div
              ref={provided.innerRef}
              {...provided.droppableProps}
              className="flex h-full gap-4 overflow-x-auto p-4 sm:p-6"
              data-testid="kanban-board"
            >
              {board.columns.map((column, index) => (
                <BoardColumn
                  key={column.id}
                  column={column}
                  index={index}
                  onAddTask={() => setAddTo(column)}
                  onOpenTask={onOpenTask}
                  onDeleteTask={(id) => deleteTask.mutate(id)}
                  onDeleteColumn={() => deleteColumn.mutate(column.id)}
                />
              ))}
              {provided.placeholder}
              {can('board:manage') && <AddColumn boardPath={boardPath} refresh={refresh} />}
            </div>
          )}
        </Droppable>
      </DragDropContext>
      {addTo && <AddTaskDialog column={addTo} boardId={board.id} close={() => setAddTo(null)} />}
    </>
  );
}

/** The target list after moving an item into it. Source and target may be the same list. */
function move<T>(source: T[], from: number, target: T[], to: number): T[] {
  const item = source[from];
  if (item === undefined) return target;
  const result = source === target ? target.filter((_, i) => i !== from) : [...target];
  result.splice(to, 0, item);
  return result;
}

function AddColumn({ boardPath, refresh }: { boardPath: string; refresh: string[][] }) {
  const [open, setOpen] = useState(false);
  const add = useAction((name: string) => api.post(`${boardPath}/columns`, { name }), {
    refresh,
    onSuccess: () => setOpen(false),
  });

  if (!open) {
    return (
      <Button
        variant="outline"
        className="text-muted-foreground w-72 shrink-0 justify-start border-dashed"
        onClick={() => setOpen(true)}
        data-testid="kanban-add-column"
      >
        <Plus className="h-4 w-4" />
        Add column
      </Button>
    );
  }
  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        add.mutate(String(new FormData(event.currentTarget).get('name')));
      }}
      onKeyDown={(event) => event.key === 'Escape' && setOpen(false)}
      className="bg-card h-fit w-72 shrink-0 space-y-2 rounded-xl border p-3"
    >
      <Input
        name="name"
        aria-label="Column name"
        placeholder="Column name"
        required
        maxLength={50}
        autoFocus
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={add.isPending}>
          Add
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
