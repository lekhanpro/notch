import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { v4 as uuidv4 } from 'uuid';
import type { PaginatedResponse } from '@notch/shared/types';

interface CreateBoardInput {
  projectId: string;
  name: string;
  description?: string | null;
}

interface UpdateBoardInput {
  name?: string;
  description?: string | null;
}

interface CreateColumnInput {
  boardId: string;
  name: string;
  color?: string | null;
  wipLimit?: number | null;
}

interface UpdateColumnInput {
  name?: string;
  color?: string | null;
  wipLimit?: number | null;
}

/** Gap-based position increment for ordering */
const POSITION_GAP = 1000;

@Injectable()
export class BoardService {
  private readonly logger = new Logger(BoardService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  // ── Board CRUD ──

  async createBoard(
    workspaceId: string,
    userId: string,
    input: CreateBoardInput,
  ): Promise<Record<string, unknown>> {
    // Verify project belongs to workspace
    const project = await this.prisma.project.findFirst({
      where: { id: input.projectId, workspaceId, deletedAt: null },
    });

    if (!project) {
      throw new NotFoundException({
        code: 'PROJECT_NOT_FOUND',
        message: 'Project not found in this workspace',
      });
    }

    const board = await this.prisma.board.create({
      data: {
        id: uuidv4(),
        workspaceId,
        projectId: input.projectId,
        name: input.name,
        description: input.description || null,
      },
      include: {
        columns: {
          orderBy: { position: 'asc' },
        },
      },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'created',
      entityType: 'board',
      entityId: board.id,
      after: { name: board.name, projectId: board.projectId },
    });

    return {
      id: board.id,
      projectId: board.projectId,
      name: board.name,
      description: board.description,
      columns: board.columns,
      createdAt: board.createdAt,
      updatedAt: board.updatedAt,
    };
  }

  async getBoardById(
    workspaceId: string,
    boardId: string,
  ): Promise<Record<string, unknown>> {
    const board = await this.prisma.board.findFirst({
      where: { id: boardId, workspaceId, deletedAt: null },
      include: {
        columns: {
          orderBy: { position: 'asc' },
          include: {
            tasks: {
              where: { deletedAt: null },
              orderBy: { position: 'asc' },
              include: {
                assignee: {
                  select: { id: true, name: true, avatarUrl: true },
                },
                labels: {
                  include: {
                    label: true,
                  },
                },
                _count: {
                  select: { subtasks: true, comments: true },
                },
              },
            },
          },
        },
        project: {
          select: { id: true, name: true, color: true },
        },
      },
    });

    if (!board) {
      throw new NotFoundException({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found',
      });
    }

    return {
      id: board.id,
      projectId: board.projectId,
      project: board.project,
      name: board.name,
      description: board.description,
      columns: board.columns.map((col) => ({
        id: col.id,
        name: col.name,
        position: col.position,
        color: col.color,
        wipLimit: col.wipLimit,
        tasks: col.tasks.map((task) => ({
          id: task.id,
          title: task.title,
          description: task.description,
          position: task.position,
          priority: task.priority,
          status: task.status,
          assignee: task.assignee,
          dueDate: task.dueDate,
          labels: task.labels.map((tl) => tl.label),
          subtaskCount: task._count.subtasks,
          commentCount: task._count.comments,
        })),
      })),
      createdAt: board.createdAt,
      updatedAt: board.updatedAt,
    };
  }

  async listBoards(
    workspaceId: string,
    projectId: string | undefined,
    page: number,
    limit: number,
  ): Promise<PaginatedResponse<Record<string, unknown>>> {
    const skip = (page - 1) * limit;
    const where = {
      workspaceId,
      deletedAt: null,
      ...(projectId && { projectId }),
    };

    const [boards, total] = await Promise.all([
      this.prisma.board.findMany({
        where,
        include: {
          project: {
            select: { id: true, name: true, color: true },
          },
          _count: {
            select: { columns: true },
          },
        },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.board.count({ where }),
    ]);

    return {
      data: boards.map((b) => ({
        id: b.id,
        projectId: b.projectId,
        project: b.project,
        name: b.name,
        description: b.description,
        columnCount: b._count.columns,
        createdAt: b.createdAt,
        updatedAt: b.updatedAt,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async updateBoard(
    workspaceId: string,
    boardId: string,
    userId: string,
    input: UpdateBoardInput,
  ): Promise<Record<string, unknown>> {
    const board = await this.prisma.board.findFirst({
      where: { id: boardId, workspaceId, deletedAt: null },
    });

    if (!board) {
      throw new NotFoundException({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found',
      });
    }

    const before = { name: board.name, description: board.description };

    const updated = await this.prisma.board.update({
      where: { id: boardId },
      data: {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && { description: input.description }),
      },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'updated',
      entityType: 'board',
      entityId: boardId,
      before,
      after: { name: updated.name, description: updated.description },
    });

    return {
      id: updated.id,
      projectId: updated.projectId,
      name: updated.name,
      description: updated.description,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };
  }

  async deleteBoard(
    workspaceId: string,
    boardId: string,
    userId: string,
  ): Promise<void> {
    const board = await this.prisma.board.findFirst({
      where: { id: boardId, workspaceId, deletedAt: null },
    });

    if (!board) {
      throw new NotFoundException({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found',
      });
    }

    // Soft delete (Prisma middleware converts delete to update)
    await this.prisma.board.delete({
      where: { id: boardId },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'deleted',
      entityType: 'board',
      entityId: boardId,
    });
  }

  // ── Column CRUD ──

  async createColumn(
    workspaceId: string,
    userId: string,
    input: CreateColumnInput,
  ): Promise<Record<string, unknown>> {
    const board = await this.prisma.board.findFirst({
      where: { id: input.boardId, workspaceId, deletedAt: null },
    });

    if (!board) {
      throw new NotFoundException({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found',
      });
    }

    // Get the max position in this board to place the new column at the end
    const lastColumn = await this.prisma.column.findFirst({
      where: { boardId: input.boardId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });

    const position = lastColumn ? lastColumn.position + POSITION_GAP : POSITION_GAP;

    const column = await this.prisma.column.create({
      data: {
        id: uuidv4(),
        workspaceId,
        boardId: input.boardId,
        name: input.name,
        position,
        color: input.color || null,
        wipLimit: input.wipLimit ?? null,
      },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'created',
      entityType: 'column',
      entityId: column.id,
      after: { name: column.name, boardId: column.boardId, position: column.position },
    });

    return {
      id: column.id,
      boardId: column.boardId,
      name: column.name,
      position: column.position,
      color: column.color,
      wipLimit: column.wipLimit,
      createdAt: column.createdAt,
      updatedAt: column.updatedAt,
    };
  }

  async updateColumn(
    workspaceId: string,
    columnId: string,
    userId: string,
    input: UpdateColumnInput,
  ): Promise<Record<string, unknown>> {
    const column = await this.prisma.column.findFirst({
      where: { id: columnId, workspaceId },
    });

    if (!column) {
      throw new NotFoundException({
        code: 'COLUMN_NOT_FOUND',
        message: 'Column not found',
      });
    }

    const before = { name: column.name, color: column.color, wipLimit: column.wipLimit };

    const updated = await this.prisma.column.update({
      where: { id: columnId },
      data: {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.color !== undefined && { color: input.color }),
        ...(input.wipLimit !== undefined && { wipLimit: input.wipLimit }),
      },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'updated',
      entityType: 'column',
      entityId: columnId,
      before,
      after: { name: updated.name, color: updated.color, wipLimit: updated.wipLimit },
    });

    return {
      id: updated.id,
      boardId: updated.boardId,
      name: updated.name,
      position: updated.position,
      color: updated.color,
      wipLimit: updated.wipLimit,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };
  }

  async deleteColumn(
    workspaceId: string,
    columnId: string,
    userId: string,
  ): Promise<void> {
    const column = await this.prisma.column.findFirst({
      where: { id: columnId, workspaceId },
      include: { _count: { select: { tasks: true } } },
    });

    if (!column) {
      throw new NotFoundException({
        code: 'COLUMN_NOT_FOUND',
        message: 'Column not found',
      });
    }

    if (column._count.tasks > 0) {
      throw new BadRequestException({
        code: 'COLUMN_HAS_TASKS',
        message: 'Cannot delete a column that contains tasks. Move or delete tasks first.',
      });
    }

    await this.prisma.column.delete({
      where: { id: columnId },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'deleted',
      entityType: 'column',
      entityId: columnId,
    });
  }

  /**
   * Reorder columns within a board.
   * Accepts an ordered array of column IDs and reassigns positions using gap-based positioning.
   */
  async reorderColumns(
    workspaceId: string,
    boardId: string,
    columnIds: string[],
    userId: string,
  ): Promise<Array<{ id: string; position: number }>> {
    // Verify all columns belong to this board
    const columns = await this.prisma.column.findMany({
      where: { boardId, workspaceId },
      select: { id: true },
    });

    const existingIds = new Set(columns.map((c) => c.id));
    for (const id of columnIds) {
      if (!existingIds.has(id)) {
        throw new BadRequestException({
          code: 'INVALID_COLUMN_ID',
          message: `Column ${id} does not belong to this board`,
        });
      }
    }

    // Assign new positions using gap-based ordering
    const updates = columnIds.map((id, index) => ({
      id,
      position: (index + 1) * POSITION_GAP,
    }));

    await this.prisma.$transaction(
      updates.map((u) =>
        this.prisma.column.update({
          where: { id: u.id },
          data: { position: u.position },
        }),
      ),
    );

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'reordered',
      entityType: 'column',
      entityId: boardId,
      after: { columnOrder: columnIds },
    });

    return updates;
  }
}
