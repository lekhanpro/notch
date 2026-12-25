import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Feature } from '@notch/shared/entitlements';
import type {
  BoardFilterInput,
  CreateBoardInput,
  CreateColumnInput,
  UpdateBoardInput,
  UpdateColumnInput,
} from '@notch/shared/validation';
import type { Tenant } from '../../common/access/access.decorators';
import { page } from '../../common/envelope.interceptor';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { SearchIndex } from '../ai/search-index.service';
import { audit } from '../audit/audit';
import { assertEntitled } from '../billing/entitlements';
import { findProject } from '../project/project.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { cardInclude, POSITION_GAP, toCard } from '../task/task.shared';

const DEFAULT_COLUMNS = [
  { name: 'To Do', color: '#94a3b8', taskStatus: 'todo' },
  { name: 'In Progress', color: '#3b82f6', taskStatus: 'in_progress' },
  { name: 'In Review', color: '#f59e0b', taskStatus: 'in_review' },
  { name: 'Done', color: '#22c55e', taskStatus: 'done' },
];

const columnFields = {
  id: true,
  boardId: true,
  name: true,
  position: true,
  color: true,
  wipLimit: true,
  taskStatus: true,
} as const;

@Injectable()
export class BoardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly index: SearchIndex,
  ) {}

  /** Creates a board with the four default columns. */
  create(tenant: Tenant, input: CreateBoardInput) {
    const { workspaceId } = tenant;
    return this.prisma.withTenant(workspaceId, async (tx) => {
      await findProject(tx, workspaceId, input.projectId);
      await assertEntitled(tx, workspaceId, Feature.MAX_BOARDS_PER_PROJECT, () =>
        tx.board.count({ where: { workspaceId, projectId: input.projectId, deletedAt: null } }),
      );
      const board = await tx.board.create({
        data: { workspaceId, ...input },
        select: { id: true, name: true, description: true, projectId: true },
      });
      await tx.column.createMany({
        data: DEFAULT_COLUMNS.map((column, i) => ({
          workspaceId,
          boardId: board.id,
          position: (i + 1) * POSITION_GAP,
          ...column,
        })),
      });
      await audit(tx, tenant, {
        action: 'created',
        entityType: 'board',
        entityId: board.id,
        after: { name: board.name, projectId: board.projectId },
      });
      return board;
    });
  }

  list({ workspaceId }: Tenant, query: BoardFilterInput) {
    const where = { workspaceId, deletedAt: null, projectId: query.projectId };
    return this.prisma.withTenant(workspaceId, async (tx) => {
      const boards = await tx.board.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: { id: true, name: true, description: true, projectId: true, updatedAt: true },
      });
      return page(boards, await tx.board.count({ where }), query);
    });
  }

  /** The board as the web app draws it: columns in order, each with its cards. */
  get({ workspaceId }: Tenant, boardId: string) {
    return this.prisma.withTenant(workspaceId, async (tx) => {
      const board = await tx.board.findFirst({
        where: { id: boardId, workspaceId, deletedAt: null },
        select: {
          id: true,
          name: true,
          description: true,
          project: { select: { id: true, name: true, color: true } },
          columns: {
            orderBy: { position: 'asc' },
            select: {
              ...columnFields,
              tasks: {
                where: { deletedAt: null },
                orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
                include: cardInclude,
              },
            },
          },
        },
      });
      if (!board) throw boardNotFound();
      return {
        ...board,
        columns: board.columns.map((column) => ({ ...column, tasks: column.tasks.map(toCard) })),
      };
    });
  }

  async update(tenant: Tenant, boardId: string, input: UpdateBoardInput) {
    const { workspaceId } = tenant;
    const board = await this.prisma.withTenant(workspaceId, async (tx) => {
      const before = await findBoard(tx, workspaceId, boardId);
      const after = await tx.board.update({
        where: { id: boardId },
        data: input,
        select: { id: true, name: true, description: true, projectId: true },
      });
      await audit(tx, tenant, {
        action: 'updated',
        entityType: 'board',
        entityId: boardId,
        before: { name: before.name, description: before.description },
        after: { name: after.name, description: after.description },
      });
      return after;
    });
    this.realtime.boardChanged(workspaceId, boardId);
    return board;
  }

  /** Soft-deletes the board and its tasks. */
  async delete(tenant: Tenant, boardId: string): Promise<void> {
    const { workspaceId } = tenant;
    await this.prisma.withTenant(workspaceId, async (tx) => {
      const { name } = await findBoard(tx, workspaceId, boardId);
      const deletedAt = new Date();
      await this.index.removeTasks(tx, workspaceId, { boardId });
      await tx.task.updateMany({
        where: { workspaceId, boardId, deletedAt: null },
        data: { deletedAt },
      });
      await tx.board.update({ where: { id: boardId }, data: { deletedAt } });
      await audit(tx, tenant, {
        action: 'deleted',
        entityType: 'board',
        entityId: boardId,
        before: { name },
      });
    });
    this.realtime.boardChanged(workspaceId, boardId);
  }

  // ── Columns ──

  async createColumn(tenant: Tenant, boardId: string, input: CreateColumnInput) {
    const { workspaceId } = tenant;
    const column = await this.prisma.withTenant(workspaceId, async (tx) => {
      await findBoard(tx, workspaceId, boardId);
      const { _max } = await tx.column.aggregate({
        where: { workspaceId, boardId },
        _max: { position: true },
      });
      const column = await tx.column.create({
        data: { workspaceId, boardId, position: (_max.position ?? 0) + POSITION_GAP, ...input },
        select: columnFields,
      });
      await audit(tx, tenant, {
        action: 'created',
        entityType: 'column',
        entityId: column.id,
        after: { name: column.name, boardId },
      });
      return column;
    });
    this.realtime.boardChanged(workspaceId, boardId);
    return column;
  }

  async updateColumn(tenant: Tenant, boardId: string, columnId: string, input: UpdateColumnInput) {
    const { workspaceId } = tenant;
    const column = await this.prisma.withTenant(workspaceId, async (tx) => {
      const before = await findColumn(tx, workspaceId, boardId, columnId);
      const after = await tx.column.update({
        where: { id: columnId },
        data: input,
        select: columnFields,
      });
      await audit(tx, tenant, {
        action: 'updated',
        entityType: 'column',
        entityId: columnId,
        before,
        after,
      });
      return after;
    });
    this.realtime.boardChanged(workspaceId, boardId);
    return column;
  }

  async deleteColumn(tenant: Tenant, boardId: string, columnId: string): Promise<void> {
    const { workspaceId } = tenant;
    await this.prisma.withTenant(workspaceId, async (tx) => {
      // Blocks tasks from being added while we check that there are none.
      await tx.$queryRaw`SELECT id FROM columns WHERE id = ${columnId}::uuid FOR UPDATE`;
      const { name } = await findColumn(tx, workspaceId, boardId, columnId);
      if (await tx.task.count({ where: { workspaceId, columnId, deletedAt: null } })) {
        throw new BadRequestException({
          code: 'COLUMN_HAS_TASKS',
          message: 'Move or delete the tasks in this column first',
        });
      }
      await tx.column.delete({ where: { id: columnId } });
      await audit(tx, tenant, {
        action: 'deleted',
        entityType: 'column',
        entityId: columnId,
        before: { name, boardId },
      });
    });
    this.realtime.boardChanged(workspaceId, boardId);
  }

  /** Takes the ids of all columns of the board in their new order. */
  async reorderColumns(tenant: Tenant, boardId: string, columnIds: string[]): Promise<void> {
    const { workspaceId } = tenant;
    await this.prisma.withTenant(workspaceId, async (tx) => {
      await findBoard(tx, workspaceId, boardId);
      const columns = await tx.column.findMany({
        where: { workspaceId, boardId },
        select: { id: true },
      });
      const wanted = new Set(columnIds);
      if (
        wanted.size !== columnIds.length ||
        wanted.size !== columns.length ||
        !columns.every((c) => wanted.has(c.id))
      ) {
        throw new BadRequestException({
          code: 'COLUMN_MISMATCH',
          message: 'List every column of this board exactly once',
        });
      }
      for (const [i, id] of columnIds.entries()) {
        await tx.column.update({ where: { id }, data: { position: (i + 1) * POSITION_GAP } });
      }
      await audit(tx, tenant, {
        action: 'reordered',
        entityType: 'board',
        entityId: boardId,
        after: { columnIds },
      });
    });
    this.realtime.boardChanged(workspaceId, boardId);
  }
}

const boardNotFound = () =>
  new NotFoundException({ code: 'BOARD_NOT_FOUND', message: 'Board not found' });

async function findBoard(tx: Tx, workspaceId: string, id: string) {
  const board = await tx.board.findFirst({ where: { id, workspaceId, deletedAt: null } });
  if (!board) throw boardNotFound();
  return board;
}

async function findColumn(tx: Tx, workspaceId: string, boardId: string, id: string) {
  const column = await tx.column.findFirst({
    where: { id, workspaceId, boardId, board: { deletedAt: null } },
    select: columnFields,
  });
  if (!column) {
    throw new NotFoundException({ code: 'COLUMN_NOT_FOUND', message: 'Column not found' });
  }
  return column;
}
