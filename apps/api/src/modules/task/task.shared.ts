import type { Prisma } from '../../generated/prisma/client';

/** Positions are spaced out so that most moves change a single row. */
export const POSITION_GAP = 1000;

/**
 * The position that puts an item at `index` among neighbours with the given
 * ascending positions, or null when the neighbours leave no room in between.
 */
export function positionAt(neighbours: number[], index: number): number | null {
  const next = neighbours[index];
  if (next === undefined) return (neighbours.at(-1) ?? 0) + POSITION_GAP;
  const previous = index > 0 ? neighbours[index - 1]! : 0;
  const middle = Math.floor((previous + next) / 2);
  return middle > previous && middle < next ? middle : null;
}

export const personSelect = { select: { id: true, name: true, avatarUrl: true } } as const;

export const cardInclude = {
  assignee: personSelect,
  labels: { select: { label: { select: { id: true, name: true, color: true } } } },
  subtasks: { select: { completed: true } },
  _count: { select: { comments: { where: { deletedAt: null } } } },
} as const satisfies Prisma.TaskInclude;

type TaskWithCard = Prisma.TaskGetPayload<{ include: typeof cardInclude }>;

export function toCard(task: TaskWithCard) {
  return {
    id: task.id,
    columnId: task.columnId,
    title: task.title,
    description: task.description,
    priority: task.priority,
    status: task.status,
    dueDate: task.dueDate,
    assignee: task.assignee,
    labels: task.labels.map((l) => l.label),
    subtaskCount: task.subtasks.length,
    subtaskCompleted: task.subtasks.filter((s) => s.completed).length,
    commentCount: task._count.comments,
  };
}
