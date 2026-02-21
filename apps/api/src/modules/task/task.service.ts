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

interface CreateTaskInput {
  columnId: string;
  boardId: string;
  projectId: string;
  title: string;
  description?: string | null;
  priority?: string;
  assigneeId?: string | null;
  dueDate?: string | null;
  startDate?: string | null;
  labelIds?: string[];
}

interface UpdateTaskInput {
  title?: string;
  description?: string | null;
  priority?: string;
  assigneeId?: string | null;
  dueDate?: string | null;
  startDate?: string | null;
  estimatedHours?: number | null;
  status?: string;
  labelIds?: string[];
}

interface MoveTaskInput {
  columnId: string;
  position: number;
}

interface TaskFilterInput {
  assigneeId?: string;
  priority?: string;
  status?: string;
  dueBefore?: string;
  dueAfter?: string;
  search?: string;
  labelIds?: string[];
}

interface CreateSubtaskInput {
  taskId: string;
  title: string;
  assigneeId?: string | null;
}

interface BulkUpdateInput {
  taskIds: string[];
  action: string;
  payload: Record<string, unknown>;
}

const POSITION_GAP = 1000;

@Injectable()
export class TaskService {
  private readonly logger = new Logger(TaskService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  // ── Task CRUD ──

  async createTask(
    workspaceId: string,
    userId: string,
    input: CreateTaskInput,
  ): Promise<Record<string, unknown>> {
    // Verify column exists and belongs to workspace
    const column = await this.prisma.column.findFirst({
      where: { id: input.columnId, workspaceId },
      include: { _count: { select: { tasks: true } } },
    });

    if (!column) {
      throw new NotFoundException({
        code: 'COLUMN_NOT_FOUND',
        message: 'Column not found in this workspace',
      });
    }

    // Check WIP limit
    if (column.wipLimit !== null && column._count.tasks >= column.wipLimit) {
      throw new BadRequestException({
        code: 'WIP_LIMIT_EXCEEDED',
        message: `Column "${column.name}" has reached its WIP limit of ${column.wipLimit}`,
      });
    }

    // Get the max position in this column
    const lastTask = await this.prisma.task.findFirst({
      where: { columnId: input.columnId, deletedAt: null },
      orderBy: { position: 'desc' },
      select: { position: true },
    });

    const position = lastTask ? lastTask.position + POSITION_GAP : POSITION_GAP;

    const task = await this.prisma.task.create({
      data: {
        id: uuidv4(),
        workspaceId,
        columnId: input.columnId,
        boardId: input.boardId,
        projectId: input.projectId,
        title: input.title,
        description: input.description || null,
        position,
        priority: input.priority || 'none',
        status: 'todo',
        assigneeId: input.assigneeId || null,
        reporterId: userId,
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        startDate: input.startDate ? new Date(input.startDate) : null,
        ...(input.labelIds && input.labelIds.length > 0
          ? {
              labels: {
                create: input.labelIds.map((labelId) => ({
                  labelId,
                })),
              },
            }
          : {}),
      },
      include: {
        assignee: {
          select: { id: true, name: true, avatarUrl: true },
        },
        reporter: {
          select: { id: true, name: true, avatarUrl: true },
        },
        labels: {
          include: { label: true },
        },
      },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'created',
      entityType: 'task',
      entityId: task.id,
      after: {
        title: task.title,
        columnId: task.columnId,
        priority: task.priority,
        assigneeId: task.assigneeId,
      },
    });

    return this.formatTask(task);
  }

  async getTaskById(
    workspaceId: string,
    taskId: string,
  ): Promise<Record<string, unknown>> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, workspaceId, deletedAt: null },
      include: {
        assignee: {
          select: { id: true, name: true, email: true, avatarUrl: true },
        },
        reporter: {
          select: { id: true, name: true, email: true, avatarUrl: true },
        },
        labels: {
          include: { label: true },
        },
        subtasks: {
          orderBy: { position: 'asc' },
          include: {
            assignee: {
              select: { id: true, name: true, avatarUrl: true },
            },
          },
        },
        checklists: {
          orderBy: { position: 'asc' },
        },
        comments: {
          where: { deletedAt: null, parentId: null },
          orderBy: { createdAt: 'asc' },
          include: {
            author: {
              select: { id: true, name: true, avatarUrl: true },
            },
            replies: {
              where: { deletedAt: null },
              orderBy: { createdAt: 'asc' },
              include: {
                author: {
                  select: { id: true, name: true, avatarUrl: true },
                },
              },
            },
          },
        },
        column: {
          select: { id: true, name: true },
        },
      },
    });

    if (!task) {
      throw new NotFoundException({
        code: 'TASK_NOT_FOUND',
        message: 'Task not found',
      });
    }

    return {
      id: task.id,
      columnId: task.columnId,
      column: task.column,
      boardId: task.boardId,
      projectId: task.projectId,
      title: task.title,
      description: task.description,
      position: task.position,
      priority: task.priority,
      status: task.status,
      assignee: task.assignee,
      reporter: task.reporter,
      dueDate: task.dueDate,
      startDate: task.startDate,
      estimatedHours: task.estimatedHours,
      labels: task.labels.map((tl) => tl.label),
      subtasks: task.subtasks.map((s) => ({
        id: s.id,
        title: s.title,
        completed: s.completed,
        position: s.position,
        assignee: s.assignee,
      })),
      checklists: task.checklists.map((c) => ({
        id: c.id,
        title: c.title,
        completed: c.completed,
        position: c.position,
      })),
      comments: task.comments.map((c) => ({
        id: c.id,
        content: c.content,
        author: c.author,
        editedAt: c.editedAt,
        createdAt: c.createdAt,
        replies: c.replies.map((r) => ({
          id: r.id,
          content: r.content,
          author: r.author,
          editedAt: r.editedAt,
          createdAt: r.createdAt,
        })),
      })),
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
    };
  }

  async listTasks(
    workspaceId: string,
    filters: TaskFilterInput,
    page: number,
    limit: number,
    sortBy: string = 'createdAt',
    sortOrder: 'asc' | 'desc' = 'desc',
  ): Promise<PaginatedResponse<Record<string, unknown>>> {
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {
      workspaceId,
      deletedAt: null,
    };

    if (filters.assigneeId) where['assigneeId'] = filters.assigneeId;
    if (filters.priority) where['priority'] = filters.priority;
    if (filters.status) where['status'] = filters.status;
    if (filters.dueBefore || filters.dueAfter) {
      where['dueDate'] = {
        ...(filters.dueBefore && { lte: new Date(filters.dueBefore) }),
        ...(filters.dueAfter && { gte: new Date(filters.dueAfter) }),
      };
    }
    if (filters.search) {
      where['OR'] = [
        { title: { contains: filters.search, mode: 'insensitive' } },
        { description: { contains: filters.search, mode: 'insensitive' } },
      ];
    }
    if (filters.labelIds && filters.labelIds.length > 0) {
      where['labels'] = {
        some: {
          labelId: { in: filters.labelIds },
        },
      };
    }

    const orderBy: Record<string, string> = {};
    const allowedSortFields = ['createdAt', 'updatedAt', 'dueDate', 'priority', 'title', 'position'];
    if (allowedSortFields.includes(sortBy)) {
      orderBy[sortBy] = sortOrder;
    } else {
      orderBy['createdAt'] = 'desc';
    }

    const [tasks, total] = await Promise.all([
      this.prisma.task.findMany({
        where: where as Parameters<typeof this.prisma.task.findMany>[0] extends { where?: infer W } ? W : never,
        include: {
          assignee: {
            select: { id: true, name: true, avatarUrl: true },
          },
          labels: {
            include: { label: true },
          },
          _count: {
            select: { subtasks: true, comments: true },
          },
        },
        skip,
        take: limit,
        orderBy,
      }),
      this.prisma.task.count({
        where: where as Parameters<typeof this.prisma.task.count>[0] extends { where?: infer W } ? W : never,
      }),
    ]);

    return {
      data: tasks.map((task) => ({
        id: task.id,
        columnId: task.columnId,
        boardId: task.boardId,
        projectId: task.projectId,
        title: task.title,
        position: task.position,
        priority: task.priority,
        status: task.status,
        assignee: task.assignee,
        dueDate: task.dueDate,
        labels: task.labels.map((tl) => tl.label),
        subtaskCount: task._count.subtasks,
        commentCount: task._count.comments,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async updateTask(
    workspaceId: string,
    taskId: string,
    userId: string,
    input: UpdateTaskInput,
  ): Promise<Record<string, unknown>> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, workspaceId, deletedAt: null },
      include: { labels: true },
    });

    if (!task) {
      throw new NotFoundException({
        code: 'TASK_NOT_FOUND',
        message: 'Task not found',
      });
    }

    const before = {
      title: task.title,
      description: task.description,
      priority: task.priority,
      status: task.status,
      assigneeId: task.assigneeId,
      dueDate: task.dueDate,
    };

    // Handle label updates
    if (input.labelIds !== undefined) {
      // Delete existing labels
      await this.prisma.taskLabel.deleteMany({
        where: { taskId },
      });

      // Create new labels
      if (input.labelIds.length > 0) {
        await this.prisma.taskLabel.createMany({
          data: input.labelIds.map((labelId) => ({
            taskId,
            labelId,
          })),
        });
      }
    }

    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: {
        ...(input.title !== undefined && { title: input.title }),
        ...(input.description !== undefined && { description: input.description }),
        ...(input.priority !== undefined && { priority: input.priority }),
        ...(input.status !== undefined && { status: input.status }),
        ...(input.assigneeId !== undefined && { assigneeId: input.assigneeId }),
        ...(input.dueDate !== undefined && {
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
        }),
        ...(input.startDate !== undefined && {
          startDate: input.startDate ? new Date(input.startDate) : null,
        }),
        ...(input.estimatedHours !== undefined && { estimatedHours: input.estimatedHours }),
      },
      include: {
        assignee: {
          select: { id: true, name: true, avatarUrl: true },
        },
        labels: {
          include: { label: true },
        },
      },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'updated',
      entityType: 'task',
      entityId: taskId,
      before,
      after: {
        title: updated.title,
        description: updated.description,
        priority: updated.priority,
        status: updated.status,
        assigneeId: updated.assigneeId,
        dueDate: updated.dueDate,
      },
    });

    return this.formatTask(updated);
  }

  async deleteTask(
    workspaceId: string,
    taskId: string,
    userId: string,
  ): Promise<void> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, workspaceId, deletedAt: null },
    });

    if (!task) {
      throw new NotFoundException({
        code: 'TASK_NOT_FOUND',
        message: 'Task not found',
      });
    }

    // Soft delete (Prisma middleware converts delete to update)
    await this.prisma.task.delete({
      where: { id: taskId },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'deleted',
      entityType: 'task',
      entityId: taskId,
    });
  }

  /**
   * Move a task to a different column and/or position.
   * Handles WIP limit enforcement on the target column.
   */
  async moveTask(
    workspaceId: string,
    taskId: string,
    userId: string,
    input: MoveTaskInput,
  ): Promise<Record<string, unknown>> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, workspaceId, deletedAt: null },
    });

    if (!task) {
      throw new NotFoundException({
        code: 'TASK_NOT_FOUND',
        message: 'Task not found',
      });
    }

    const targetColumn = await this.prisma.column.findFirst({
      where: { id: input.columnId, workspaceId },
      include: { _count: { select: { tasks: true } } },
    });

    if (!targetColumn) {
      throw new NotFoundException({
        code: 'COLUMN_NOT_FOUND',
        message: 'Target column not found',
      });
    }

    // Check WIP limit (only if moving to a different column)
    if (
      task.columnId !== input.columnId &&
      targetColumn.wipLimit !== null &&
      targetColumn._count.tasks >= targetColumn.wipLimit
    ) {
      throw new BadRequestException({
        code: 'WIP_LIMIT_EXCEEDED',
        message: `Column "${targetColumn.name}" has reached its WIP limit of ${targetColumn.wipLimit}`,
      });
    }

    // Calculate position: if position provided use gap-based; otherwise append
    let newPosition = input.position * POSITION_GAP;

    // Shift other tasks if needed
    const tasksInColumn = await this.prisma.task.findMany({
      where: {
        columnId: input.columnId,
        deletedAt: null,
        id: { not: taskId },
      },
      orderBy: { position: 'asc' },
      select: { id: true, position: true },
    });

    // Insert at the given position: place between existing items
    if (input.position >= 0 && input.position < tasksInColumn.length) {
      const targetTask = tasksInColumn[input.position];
      const prevTask = input.position > 0 ? tasksInColumn[input.position - 1] : null;

      if (targetTask && prevTask) {
        // Place between prev and target
        newPosition = Math.floor((prevTask.position + targetTask.position) / 2);
        // If no gap, re-normalize all positions
        if (newPosition === prevTask.position || newPosition === targetTask.position) {
          await this.renormalizePositions(input.columnId, taskId);
          newPosition = (input.position + 1) * POSITION_GAP;
        }
      } else if (targetTask) {
        // Place before first item
        newPosition = Math.floor(targetTask.position / 2);
        if (newPosition <= 0) {
          await this.renormalizePositions(input.columnId, taskId);
          newPosition = POSITION_GAP;
        }
      }
    } else {
      // Append to end
      const lastTask = tasksInColumn[tasksInColumn.length - 1];
      newPosition = lastTask ? lastTask.position + POSITION_GAP : POSITION_GAP;
    }

    const before = { columnId: task.columnId, position: task.position };

    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: {
        columnId: input.columnId,
        position: newPosition,
      },
      include: {
        assignee: {
          select: { id: true, name: true, avatarUrl: true },
        },
        column: {
          select: { id: true, name: true },
        },
      },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'moved',
      entityType: 'task',
      entityId: taskId,
      before,
      after: { columnId: updated.columnId, position: updated.position },
    });

    return {
      id: updated.id,
      columnId: updated.columnId,
      column: updated.column,
      position: updated.position,
      title: updated.title,
    };
  }

  /**
   * Assign a task to a user.
   */
  async assignTask(
    workspaceId: string,
    taskId: string,
    assigneeId: string | null,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, workspaceId, deletedAt: null },
    });

    if (!task) {
      throw new NotFoundException({
        code: 'TASK_NOT_FOUND',
        message: 'Task not found',
      });
    }

    // Verify assignee is a workspace member (if not null)
    if (assigneeId) {
      const membership = await this.prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: { workspaceId, userId: assigneeId },
        },
      });

      if (!membership) {
        throw new BadRequestException({
          code: 'ASSIGNEE_NOT_MEMBER',
          message: 'The assignee must be a member of this workspace',
        });
      }
    }

    const before = { assigneeId: task.assigneeId };

    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: { assigneeId },
      include: {
        assignee: {
          select: { id: true, name: true, avatarUrl: true },
        },
      },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'updated',
      entityType: 'task',
      entityId: taskId,
      before,
      after: { assigneeId: updated.assigneeId },
    });

    return this.formatTask(updated);
  }

  /**
   * Bulk update tasks (move, assign, label, priority, delete).
   */
  async bulkUpdate(
    workspaceId: string,
    userId: string,
    input: BulkUpdateInput,
  ): Promise<{ updated: number }> {
    // Verify all tasks belong to workspace
    const tasks = await this.prisma.task.findMany({
      where: {
        id: { in: input.taskIds },
        workspaceId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (tasks.length !== input.taskIds.length) {
      throw new BadRequestException({
        code: 'INVALID_TASK_IDS',
        message: 'Some task IDs are invalid or do not belong to this workspace',
      });
    }

    let updatedCount = 0;

    switch (input.action) {
      case 'assign': {
        const assigneeId = input.payload['assigneeId'] as string | null;
        await this.prisma.task.updateMany({
          where: { id: { in: input.taskIds }, workspaceId },
          data: { assigneeId },
        });
        updatedCount = input.taskIds.length;
        break;
      }

      case 'priority': {
        const priority = input.payload['priority'] as string;
        await this.prisma.task.updateMany({
          where: { id: { in: input.taskIds }, workspaceId },
          data: { priority },
        });
        updatedCount = input.taskIds.length;
        break;
      }

      case 'move': {
        const columnId = input.payload['columnId'] as string;
        const column = await this.prisma.column.findFirst({
          where: { id: columnId, workspaceId },
          include: { _count: { select: { tasks: true } } },
        });

        if (!column) {
          throw new NotFoundException({
            code: 'COLUMN_NOT_FOUND',
            message: 'Target column not found',
          });
        }

        // Check WIP limit
        if (column.wipLimit !== null) {
          const currentTasks = column._count.tasks;
          const movingIn = input.taskIds.length;
          if (currentTasks + movingIn > column.wipLimit) {
            throw new BadRequestException({
              code: 'WIP_LIMIT_EXCEEDED',
              message: `Moving ${movingIn} tasks would exceed column WIP limit of ${column.wipLimit}`,
            });
          }
        }

        await this.prisma.task.updateMany({
          where: { id: { in: input.taskIds }, workspaceId },
          data: { columnId },
        });
        updatedCount = input.taskIds.length;
        break;
      }

      case 'delete': {
        await this.prisma.task.updateMany({
          where: { id: { in: input.taskIds }, workspaceId },
          data: { deletedAt: new Date() },
        });
        updatedCount = input.taskIds.length;
        break;
      }

      default:
        throw new BadRequestException({
          code: 'INVALID_BULK_ACTION',
          message: `Unknown bulk action: ${input.action}`,
        });
    }

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'updated',
      entityType: 'task',
      entityId: input.taskIds[0]!,
      after: {
        bulkAction: input.action,
        taskIds: input.taskIds,
        count: updatedCount,
      },
    });

    return { updated: updatedCount };
  }

  // ── Subtask CRUD ──

  async createSubtask(
    workspaceId: string,
    userId: string,
    input: CreateSubtaskInput,
  ): Promise<Record<string, unknown>> {
    const task = await this.prisma.task.findFirst({
      where: { id: input.taskId, workspaceId, deletedAt: null },
    });

    if (!task) {
      throw new NotFoundException({
        code: 'TASK_NOT_FOUND',
        message: 'Task not found',
      });
    }

    const lastSubtask = await this.prisma.subtask.findFirst({
      where: { taskId: input.taskId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });

    const position = lastSubtask ? lastSubtask.position + POSITION_GAP : POSITION_GAP;

    const subtask = await this.prisma.subtask.create({
      data: {
        id: uuidv4(),
        workspaceId,
        taskId: input.taskId,
        title: input.title,
        position,
        assigneeId: input.assigneeId || null,
      },
      include: {
        assignee: {
          select: { id: true, name: true, avatarUrl: true },
        },
      },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'created',
      entityType: 'task',
      entityId: subtask.id,
      after: { title: subtask.title, taskId: subtask.taskId, type: 'subtask' },
    });

    return {
      id: subtask.id,
      taskId: subtask.taskId,
      title: subtask.title,
      completed: subtask.completed,
      position: subtask.position,
      assignee: subtask.assignee,
      createdAt: subtask.createdAt,
    };
  }

  async updateSubtask(
    workspaceId: string,
    subtaskId: string,
    userId: string,
    input: { title?: string; completed?: boolean },
  ): Promise<Record<string, unknown>> {
    const subtask = await this.prisma.subtask.findFirst({
      where: { id: subtaskId, workspaceId },
    });

    if (!subtask) {
      throw new NotFoundException({
        code: 'SUBTASK_NOT_FOUND',
        message: 'Subtask not found',
      });
    }

    const updated = await this.prisma.subtask.update({
      where: { id: subtaskId },
      data: {
        ...(input.title !== undefined && { title: input.title }),
        ...(input.completed !== undefined && { completed: input.completed }),
      },
      include: {
        assignee: {
          select: { id: true, name: true, avatarUrl: true },
        },
      },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'updated',
      entityType: 'task',
      entityId: subtaskId,
      before: { title: subtask.title, completed: subtask.completed },
      after: { title: updated.title, completed: updated.completed, type: 'subtask' },
    });

    return {
      id: updated.id,
      taskId: updated.taskId,
      title: updated.title,
      completed: updated.completed,
      position: updated.position,
      assignee: updated.assignee,
    };
  }

  async deleteSubtask(
    workspaceId: string,
    subtaskId: string,
    userId: string,
  ): Promise<void> {
    const subtask = await this.prisma.subtask.findFirst({
      where: { id: subtaskId, workspaceId },
    });

    if (!subtask) {
      throw new NotFoundException({
        code: 'SUBTASK_NOT_FOUND',
        message: 'Subtask not found',
      });
    }

    await this.prisma.subtask.delete({
      where: { id: subtaskId },
    });

    await this.auditService.log({
      workspaceId,
      userId,
      action: 'deleted',
      entityType: 'task',
      entityId: subtaskId,
      after: { type: 'subtask' },
    });
  }

  // ── Checklist CRUD ──

  async createChecklistItem(
    workspaceId: string,
    taskId: string,
    userId: string,
    title: string,
  ): Promise<Record<string, unknown>> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, workspaceId, deletedAt: null },
    });

    if (!task) {
      throw new NotFoundException({
        code: 'TASK_NOT_FOUND',
        message: 'Task not found',
      });
    }

    const lastItem = await this.prisma.checklistItem.findFirst({
      where: { taskId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });

    const position = lastItem ? lastItem.position + POSITION_GAP : POSITION_GAP;

    const item = await this.prisma.checklistItem.create({
      data: {
        id: uuidv4(),
        workspaceId,
        taskId,
        title,
        position,
      },
    });

    return {
      id: item.id,
      taskId: item.taskId,
      title: item.title,
      completed: item.completed,
      position: item.position,
      createdAt: item.createdAt,
    };
  }

  async updateChecklistItem(
    workspaceId: string,
    itemId: string,
    input: { title?: string; completed?: boolean },
  ): Promise<Record<string, unknown>> {
    const item = await this.prisma.checklistItem.findFirst({
      where: { id: itemId, workspaceId },
    });

    if (!item) {
      throw new NotFoundException({
        code: 'CHECKLIST_ITEM_NOT_FOUND',
        message: 'Checklist item not found',
      });
    }

    const updated = await this.prisma.checklistItem.update({
      where: { id: itemId },
      data: {
        ...(input.title !== undefined && { title: input.title }),
        ...(input.completed !== undefined && { completed: input.completed }),
      },
    });

    return {
      id: updated.id,
      taskId: updated.taskId,
      title: updated.title,
      completed: updated.completed,
      position: updated.position,
    };
  }

  async deleteChecklistItem(
    workspaceId: string,
    itemId: string,
  ): Promise<void> {
    const item = await this.prisma.checklistItem.findFirst({
      where: { id: itemId, workspaceId },
    });

    if (!item) {
      throw new NotFoundException({
        code: 'CHECKLIST_ITEM_NOT_FOUND',
        message: 'Checklist item not found',
      });
    }

    await this.prisma.checklistItem.delete({
      where: { id: itemId },
    });
  }

  // ── Private helpers ──

  private async renormalizePositions(columnId: string, excludeTaskId?: string): Promise<void> {
    const tasks = await this.prisma.task.findMany({
      where: {
        columnId,
        deletedAt: null,
        ...(excludeTaskId && { id: { not: excludeTaskId } }),
      },
      orderBy: { position: 'asc' },
      select: { id: true },
    });

    await this.prisma.$transaction(
      tasks.map((task, index) =>
        this.prisma.task.update({
          where: { id: task.id },
          data: { position: (index + 1) * POSITION_GAP },
        }),
      ),
    );
  }

  private formatTask(task: Record<string, unknown>): Record<string, unknown> {
    const t = task as Record<string, unknown>;
    return {
      id: t['id'],
      columnId: t['columnId'],
      boardId: t['boardId'],
      projectId: t['projectId'],
      title: t['title'],
      description: t['description'],
      position: t['position'],
      priority: t['priority'],
      status: t['status'],
      assignee: t['assignee'] || null,
      reporter: t['reporter'] || null,
      dueDate: t['dueDate'] || null,
      startDate: t['startDate'] || null,
      estimatedHours: t['estimatedHours'] || null,
      labels: Array.isArray(t['labels'])
        ? (t['labels'] as Array<Record<string, unknown>>).map((tl) =>
            tl['label'] ? tl['label'] : tl,
          )
        : [],
      createdAt: t['createdAt'],
      updatedAt: t['updatedAt'],
    };
  }
}
