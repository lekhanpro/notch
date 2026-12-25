import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  BulkUpdateTasksInput,
  CreateSubtaskInput,
  CreateTaskInput,
  MoveTaskInput,
  TaskFilterInput,
  UpdateSubtaskInput,
  UpdateTaskInput,
} from '@notch/shared/validation';
import type { Tenant } from '../../common/access/access.decorators';
import { page } from '../../common/envelope.interceptor';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { SearchIndex } from '../ai/search-index.service';
import { audit } from '../audit/audit';
import { notifyAboutTask } from '../notification/notification.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { cardInclude, personSelect, POSITION_GAP, positionAt, toCard } from './task.shared';

const itemFields = { id: true, title: true, completed: true } as const;

@Injectable()
export class TaskService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly index: SearchIndex,
  ) {}

  async create(tenant: Tenant, input: CreateTaskInput) {
    const { workspaceId, userId } = tenant;
    const { columnId, labelIds, dueDate, startDate, ...fields } = input;
    const { task, notified } = await this.prisma.withTenant(workspaceId, async (tx) => {
      const column = await lockColumn(tx, workspaceId, columnId);
      await assertWipLimit(tx, column, 1);
      await assertMember(tx, workspaceId, fields.assigneeId);
      const { _max } = await tx.task.aggregate({
        where: { workspaceId, columnId, deletedAt: null },
        _max: { position: true },
      });
      const created = await tx.task.create({
        data: {
          ...fields,
          workspaceId,
          columnId,
          boardId: column.boardId,
          projectId: column.board.projectId,
          reporterId: userId,
          position: (_max.position ?? 0) + POSITION_GAP,
          dueDate: toDate(dueDate),
          startDate: toDate(startDate),
          ...statusData(column.taskStatus ?? 'todo'),
        },
      });
      await setLabels(tx, workspaceId, created.id, labelIds);
      await audit(tx, tenant, {
        action: 'created',
        entityType: 'task',
        entityId: created.id,
        after: { title: created.title, columnId, assigneeId: created.assigneeId },
      });
      await this.index.putTask(tx, created);
      return {
        task: await loadCard(tx, workspaceId, created.id),
        notified: await notifyAssignee(tx, tenant, created, null),
      };
    });
    this.publish(tenant, task.boardId, task.card.id, notified);
    this.index.embedPending(workspaceId);
    return task.card;
  }

  list({ workspaceId }: Tenant, query: TaskFilterInput) {
    const where = {
      workspaceId,
      deletedAt: null,
      assigneeId: query.assigneeId,
      priority: query.priority,
      status: query.status,
      dueDate: { lte: toDate(query.dueBefore), gte: toDate(query.dueAfter) },
      ...(query.search && {
        OR: [
          { title: { contains: query.search, mode: 'insensitive' as const } },
          { description: { contains: query.search, mode: 'insensitive' as const } },
        ],
      }),
    };
    if (!query.dueBefore && !query.dueAfter) delete (where as Partial<typeof where>).dueDate;
    return this.prisma.withTenant(workspaceId, async (tx) => {
      const tasks = await tx.task.findMany({
        where,
        include: cardInclude,
        orderBy: [{ [query.sortBy]: query.sortOrder }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      });
      const cards = tasks.map((t) => ({
        ...toCard(t),
        boardId: t.boardId,
        projectId: t.projectId,
        updatedAt: t.updatedAt,
      }));
      return page(cards, await tx.task.count({ where }), query);
    });
  }

  get({ workspaceId }: Tenant, taskId: string) {
    const comment = {
      select: {
        id: true,
        taskId: true,
        content: true,
        editedAt: true,
        createdAt: true,
        author: personSelect,
      },
    } as const;
    return this.prisma.withTenant(workspaceId, async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, workspaceId, deletedAt: null },
        include: {
          ...cardInclude,
          reporter: personSelect,
          subtasks: { orderBy: { position: 'asc' }, select: itemFields },
          checklists: { orderBy: { position: 'asc' }, select: itemFields },
          comments: {
            where: { deletedAt: null, parentId: null },
            orderBy: { createdAt: 'asc' },
            select: {
              ...comment.select,
              replies: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' }, ...comment },
            },
          },
        },
      });
      if (!task) throw taskNotFound();
      return {
        ...toCard(task),
        boardId: task.boardId,
        projectId: task.projectId,
        startDate: task.startDate,
        estimatedHours: task.estimatedHours,
        reporter: task.reporter,
        subtasks: task.subtasks,
        checklist: task.checklists,
        comments: task.comments,
      };
    });
  }

  async update(tenant: Tenant, taskId: string, input: UpdateTaskInput) {
    const { workspaceId } = tenant;
    const { labelIds, dueDate, startDate, status, ...fields } = input;
    const { task, notified } = await this.prisma.withTenant(workspaceId, async (tx) => {
      const before = await findTask(tx, workspaceId, taskId);
      await assertMember(tx, workspaceId, fields.assigneeId);
      const after = await tx.task.update({
        where: { id: taskId },
        data: {
          ...fields,
          dueDate: toDate(dueDate),
          startDate: toDate(startDate),
          ...(status && status !== before.status && statusData(status)),
        },
      });
      await setLabels(tx, workspaceId, taskId, labelIds);
      await audit(tx, tenant, {
        action: 'updated',
        entityType: 'task',
        entityId: taskId,
        before: auditFields(before),
        after: auditFields(after),
      });
      await this.index.putTask(tx, after);
      return {
        task: await loadCard(tx, workspaceId, taskId),
        notified: await notifyAssignee(tx, tenant, after, before.assigneeId),
      };
    });
    this.publish(tenant, task.boardId, taskId, notified);
    this.index.embedPending(workspaceId);
    return task.card;
  }

  /** Puts a task at an index of a column on the same board. */
  async move(tenant: Tenant, taskId: string, { columnId, position: index }: MoveTaskInput) {
    const { workspaceId } = tenant;
    const task = await this.prisma.withTenant(workspaceId, async (tx) => {
      const column = await lockColumn(tx, workspaceId, columnId);
      const before = await findTask(tx, workspaceId, taskId);
      if (before.boardId !== column.boardId) throw otherBoard();
      if (before.columnId !== columnId) await assertWipLimit(tx, column, 1);

      const neighbours = await tx.task.findMany({
        where: { workspaceId, columnId, deletedAt: null, id: { not: taskId } },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, position: true },
      });
      let position = positionAt(
        neighbours.map((n) => n.position),
        index,
      );
      if (position === null) {
        for (const [i, n] of neighbours.entries()) {
          await tx.task.update({
            where: { id: n.id },
            data: { position: (i + 1) * POSITION_GAP },
          });
        }
        position = index * POSITION_GAP + POSITION_GAP / 2;
      }

      const entersColumn = before.columnId !== columnId;
      await tx.task.update({
        where: { id: taskId },
        data: {
          columnId,
          position,
          ...(entersColumn && column.taskStatus && statusData(column.taskStatus)),
        },
      });
      await audit(tx, tenant, {
        action: 'moved',
        entityType: 'task',
        entityId: taskId,
        before: { columnId: before.columnId, position: before.position },
        after: { columnId, position },
      });
      return loadCard(tx, workspaceId, taskId);
    });
    this.publish(tenant, task.boardId, taskId);
    return task.card;
  }

  async bulkUpdate(tenant: Tenant, input: BulkUpdateTasksInput) {
    const { workspaceId } = tenant;
    const { taskIds: ids } = input;
    const { boardIds, notified } = await this.prisma.withTenant(workspaceId, async (tx) => {
      const where = { workspaceId, id: { in: ids }, deletedAt: null };
      const tasks = await tx.task.findMany({ where });
      if (tasks.length !== ids.length) throw taskNotFound();
      const notified: string[] = [];

      switch (input.action) {
        case 'move': {
          const { columnId } = input.payload;
          const column = await lockColumn(tx, workspaceId, columnId);
          if (tasks.some((t) => t.boardId !== column.boardId)) throw otherBoard();
          const entering = ids.filter(
            (id) => tasks.find((t) => t.id === id)?.columnId !== columnId,
          );
          await assertWipLimit(tx, column, entering.length);
          const { _max } = await tx.task.aggregate({
            where: { workspaceId, columnId, deletedAt: null },
            _max: { position: true },
          });
          for (const [i, id] of entering.entries()) {
            await tx.task.update({
              where: { id },
              data: {
                columnId,
                position: (_max.position ?? 0) + (i + 1) * POSITION_GAP,
                ...(column.taskStatus && statusData(column.taskStatus)),
              },
            });
          }
          break;
        }
        case 'assign': {
          const { assigneeId } = input.payload;
          await assertMember(tx, workspaceId, assigneeId);
          await tx.task.updateMany({ where, data: { assigneeId } });
          for (const task of tasks) {
            notified.push(
              ...(await notifyAssignee(tx, tenant, { ...task, assigneeId }, task.assigneeId)),
            );
          }
          break;
        }
        case 'priority':
          await tx.task.updateMany({ where, data: { priority: input.payload.priority } });
          break;
      }
      for (const { id } of tasks) {
        await audit(tx, tenant, {
          action: input.action === 'move' ? 'moved' : 'updated',
          entityType: 'task',
          entityId: id,
          after: input.payload,
        });
      }
      return { boardIds: new Set(tasks.map((t) => t.boardId)), notified };
    });
    for (const boardId of boardIds) this.realtime.boardChanged(workspaceId, boardId);
    for (const userId of new Set(notified)) this.realtime.notified(workspaceId, userId);
    return { updated: ids.length };
  }

  async delete(tenant: Tenant, taskId: string): Promise<void> {
    const { workspaceId } = tenant;
    const task = await this.prisma.withTenant(workspaceId, async (tx) => {
      const found = await findTask(tx, workspaceId, taskId);
      await this.index.removeTasks(tx, workspaceId, { id: taskId });
      await tx.task.update({ where: { id: taskId }, data: { deletedAt: new Date() } });
      await audit(tx, tenant, {
        action: 'deleted',
        entityType: 'task',
        entityId: taskId,
        before: { title: found.title },
      });
      return found;
    });
    this.publish(tenant, task.boardId, taskId);
  }

  // ── Subtasks and checklist items: two tables, one shape ──

  async addItem(tenant: Tenant, kind: ItemKind, taskId: string, input: CreateSubtaskInput) {
    const { workspaceId } = tenant;
    const { item, boardId } = await this.prisma.withTenant(workspaceId, async (tx) => {
      const { boardId } = await findTask(tx, workspaceId, taskId);
      const where = { workspaceId, taskId };
      const { title } = input;
      let item: { id: string; title: string; completed: boolean };
      if (kind === 'subtask') {
        await assertMember(tx, workspaceId, input.assigneeId);
        const position = ((await tx.subtask.count({ where })) + 1) * POSITION_GAP;
        item = await tx.subtask.create({
          data: { ...where, title, position, assigneeId: input.assigneeId },
          select: itemFields,
        });
      } else {
        const position = ((await tx.checklistItem.count({ where })) + 1) * POSITION_GAP;
        item = await tx.checklistItem.create({
          data: { ...where, title, position },
          select: itemFields,
        });
      }
      await audit(tx, tenant, {
        action: 'created',
        entityType: kind,
        entityId: item.id,
        after: { title, taskId },
      });
      return { item, boardId };
    });
    this.publish(tenant, boardId, taskId);
    return item;
  }

  async updateItem(
    tenant: Tenant,
    kind: ItemKind,
    taskId: string,
    itemId: string,
    data: UpdateSubtaskInput,
  ) {
    const { workspaceId } = tenant;
    const { item, boardId } = await this.prisma.withTenant(workspaceId, async (tx) => {
      const { boardId } = await findTask(tx, workspaceId, taskId);
      const where = { id: itemId, workspaceId, taskId };
      const { count } =
        kind === 'subtask'
          ? await tx.subtask.updateMany({ where, data })
          : await tx.checklistItem.updateMany({ where, data });
      if (count === 0) throw itemNotFound();
      await audit(tx, tenant, {
        action: 'updated',
        entityType: kind,
        entityId: itemId,
        after: data,
      });
      const query = { where, select: itemFields };
      const item =
        kind === 'subtask'
          ? await tx.subtask.findFirstOrThrow(query)
          : await tx.checklistItem.findFirstOrThrow(query);
      return { item, boardId };
    });
    this.publish(tenant, boardId, taskId);
    return item;
  }

  async deleteItem(tenant: Tenant, kind: ItemKind, taskId: string, itemId: string): Promise<void> {
    const { workspaceId } = tenant;
    const boardId = await this.prisma.withTenant(workspaceId, async (tx) => {
      const { boardId } = await findTask(tx, workspaceId, taskId);
      const where = { id: itemId, workspaceId, taskId };
      const { count } =
        kind === 'subtask'
          ? await tx.subtask.deleteMany({ where })
          : await tx.checklistItem.deleteMany({ where });
      if (count === 0) throw itemNotFound();
      await audit(tx, tenant, { action: 'deleted', entityType: kind, entityId: itemId });
      return boardId;
    });
    this.publish(tenant, boardId, taskId);
  }

  private publish(
    { workspaceId }: Tenant,
    boardId: string,
    taskId: string,
    notified: string[] = [],
  ): void {
    this.realtime.boardChanged(workspaceId, boardId, taskId);
    for (const userId of notified) this.realtime.notified(workspaceId, userId);
  }
}

export type ItemKind = 'subtask' | 'checklist_item';

export const taskNotFound = () =>
  new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'Task not found' });
const itemNotFound = () => new NotFoundException({ code: 'ITEM_NOT_FOUND', message: 'Not found' });
const otherBoard = () =>
  new BadRequestException({
    code: 'OTHER_BOARD',
    message: 'Tasks can only move between columns of their own board',
  });

export async function findTask(tx: Tx, workspaceId: string, id: string) {
  const task = await tx.task.findFirst({ where: { id, workspaceId, deletedAt: null } });
  if (!task) throw taskNotFound();
  return task;
}

/** Locks the column until the transaction ends, so WIP limits and positions hold under load. */
async function lockColumn(tx: Tx, workspaceId: string, id: string) {
  await tx.$queryRaw`SELECT id FROM columns WHERE id = ${id}::uuid FOR UPDATE`;
  const column = await tx.column.findFirst({
    where: { id, workspaceId, board: { deletedAt: null } },
    include: { board: { select: { projectId: true } } },
  });
  if (!column) {
    throw new NotFoundException({ code: 'COLUMN_NOT_FOUND', message: 'Column not found' });
  }
  return column;
}

async function assertWipLimit(
  tx: Tx,
  column: { id: string; name: string; workspaceId: string; wipLimit: number | null },
  entering: number,
): Promise<void> {
  if (column.wipLimit === null || entering === 0) return;
  const current = await tx.task.count({
    where: { workspaceId: column.workspaceId, columnId: column.id, deletedAt: null },
  });
  if (current + entering > column.wipLimit) {
    throw new BadRequestException({
      code: 'WIP_LIMIT_EXCEEDED',
      message: `"${column.name}" is limited to ${column.wipLimit} tasks`,
    });
  }
}

async function assertMember(tx: Tx, workspaceId: string, userId?: string | null): Promise<void> {
  if (!userId) return;
  if (!(await tx.workspaceMember.findFirst({ where: { workspaceId, userId } }))) {
    throw new BadRequestException({
      code: 'ASSIGNEE_NOT_MEMBER',
      message: 'The assignee must be a member of this workspace',
    });
  }
}

/** Replaces the labels of a task. Undefined leaves them as they are. */
async function setLabels(tx: Tx, workspaceId: string, taskId: string, labelIds?: string[]) {
  if (!labelIds) return;
  const ids = [...new Set(labelIds)];
  if ((await tx.label.count({ where: { workspaceId, id: { in: ids } } })) !== ids.length) {
    throw new BadRequestException({ code: 'LABEL_NOT_FOUND', message: 'Label not found' });
  }
  await tx.taskLabel.deleteMany({ where: { workspaceId, taskId } });
  await tx.taskLabel.createMany({ data: ids.map((labelId) => ({ workspaceId, taskId, labelId })) });
}

async function loadCard(tx: Tx, workspaceId: string, id: string) {
  const task = await tx.task.findFirstOrThrow({ where: { id, workspaceId }, include: cardInclude });
  return { boardId: task.boardId, card: toCard(task) };
}

function notifyAssignee(
  tx: Tx,
  tenant: Tenant,
  task: { id: string; title: string; assigneeId: string | null },
  previousAssigneeId: string | null,
): Promise<string[]> {
  if (task.assigneeId === previousAssigneeId) return Promise.resolve([]);
  return notifyAboutTask(tx, tenant, [task.assigneeId], {
    type: 'task_assigned',
    title: 'New task assigned',
    body: `You were assigned to "${task.title}"`,
    taskId: task.id,
  });
}

function statusData(status: string) {
  return { status, completedAt: status === 'done' ? new Date() : null };
}

function auditFields(task: {
  title: string;
  description: string | null;
  priority: string;
  status: string;
  assigneeId: string | null;
  dueDate: Date | null;
}) {
  const { title, description, priority, status, assigneeId, dueDate } = task;
  return {
    title,
    description,
    priority,
    status,
    assigneeId,
    dueDate: dueDate?.toISOString() ?? null,
  };
}

/** Keeps undefined (leave unchanged) apart from null (clear). */
function toDate<T extends string | null | undefined>(value: T) {
  return (value ? new Date(value) : value) as T extends string ? Date : Exclude<T, string>;
}
