import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam, ApiQuery } from '@nestjs/swagger';
import { TaskService } from './task.service';
import { AuthenticatedGuard } from '../../common/guards/authenticated.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUserId, CurrentWorkspaceId } from '../../common/decorators/current-user.decorator';

class CreateTaskDto {
  columnId!: string;
  boardId!: string;
  projectId!: string;
  title!: string;
  description?: string | null;
  priority?: string;
  assigneeId?: string | null;
  dueDate?: string | null;
  startDate?: string | null;
  labelIds?: string[];
}

class UpdateTaskDto {
  title?: string;
  description?: string | null;
  priority?: string;
  status?: string;
  assigneeId?: string | null;
  dueDate?: string | null;
  startDate?: string | null;
  estimatedHours?: number | null;
  labelIds?: string[];
}

class MoveTaskDto {
  columnId!: string;
  position!: number;
}

class AssignTaskDto {
  assigneeId!: string | null;
}

class BulkUpdateDto {
  taskIds!: string[];
  action!: string;
  payload!: Record<string, unknown>;
}

class CreateSubtaskDto {
  title!: string;
  assigneeId?: string | null;
}

class UpdateSubtaskDto {
  title?: string;
  completed?: boolean;
}

class CreateChecklistDto {
  title!: string;
}

class UpdateChecklistDto {
  title?: string;
  completed?: boolean;
}

@ApiTags('tasks')
@Controller('workspaces/:workspaceId/tasks')
@UseGuards(AuthenticatedGuard, RbacGuard)
export class TaskController {
  constructor(private readonly taskService: TaskService) {}

  @Post()
  @RequirePermission('task:create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new task' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiResponse({ status: 201, description: 'Task created' })
  async create(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Body() body: CreateTaskDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const task = await this.taskService.createTask(workspaceId, userId, body);
    return { success: true, data: task };
  }

  @Get()
  @RequirePermission('task:read')
  @ApiOperation({ summary: 'List tasks with filtering, sorting, and pagination' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'sortBy', required: false, type: String })
  @ApiQuery({ name: 'sortOrder', required: false, enum: ['asc', 'desc'] })
  @ApiQuery({ name: 'assigneeId', required: false, type: String })
  @ApiQuery({ name: 'priority', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiResponse({ status: 200, description: 'List of tasks' })
  async list(
    @CurrentWorkspaceId() workspaceId: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: 'asc' | 'desc',
    @Query('assigneeId') assigneeId?: string,
    @Query('priority') priority?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('dueBefore') dueBefore?: string,
    @Query('dueAfter') dueAfter?: string,
  ): Promise<{ success: true; data: Record<string, unknown>[]; meta: Record<string, unknown> }> {
    const result = await this.taskService.listTasks(
      workspaceId,
      { assigneeId, priority, status, search, dueBefore, dueAfter },
      page || 1,
      limit || 20,
      sortBy || 'createdAt',
      sortOrder || 'desc',
    );
    return { success: true, data: result.data, meta: result.meta };
  }

  @Get(':taskId')
  @RequirePermission('task:read')
  @ApiOperation({ summary: 'Get task details with subtasks, checklists, and comments' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'taskId', type: String })
  @ApiResponse({ status: 200, description: 'Task details' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  async getById(
    @CurrentWorkspaceId() workspaceId: string,
    @Param('taskId') taskId: string,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const task = await this.taskService.getTaskById(workspaceId, taskId);
    return { success: true, data: task };
  }

  @Patch(':taskId')
  @RequirePermission('task:update')
  @ApiOperation({ summary: 'Update a task' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'taskId', type: String })
  @ApiResponse({ status: 200, description: 'Task updated' })
  async update(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('taskId') taskId: string,
    @Body() body: UpdateTaskDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const task = await this.taskService.updateTask(workspaceId, taskId, userId, body);
    return { success: true, data: task };
  }

  @Delete(':taskId')
  @RequirePermission('task:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a task (soft delete)' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'taskId', type: String })
  @ApiResponse({ status: 204, description: 'Task deleted' })
  async delete(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('taskId') taskId: string,
  ): Promise<void> {
    await this.taskService.deleteTask(workspaceId, taskId, userId);
  }

  @Post(':taskId/move')
  @RequirePermission('task:update')
  @ApiOperation({ summary: 'Move a task to a different column/position' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'taskId', type: String })
  @ApiResponse({ status: 200, description: 'Task moved' })
  async move(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('taskId') taskId: string,
    @Body() body: MoveTaskDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const task = await this.taskService.moveTask(workspaceId, taskId, userId, body);
    return { success: true, data: task };
  }

  @Post(':taskId/assign')
  @RequirePermission('task:assign')
  @ApiOperation({ summary: 'Assign or unassign a task' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'taskId', type: String })
  @ApiResponse({ status: 200, description: 'Task assignment updated' })
  async assign(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('taskId') taskId: string,
    @Body() body: AssignTaskDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const task = await this.taskService.assignTask(workspaceId, taskId, body.assigneeId, userId);
    return { success: true, data: task };
  }

  @Post('bulk-update')
  @RequirePermission('task:update')
  @ApiOperation({ summary: 'Bulk update multiple tasks' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiResponse({ status: 200, description: 'Tasks updated' })
  async bulkUpdate(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Body() body: BulkUpdateDto,
  ): Promise<{ success: true; data: { updated: number } }> {
    const result = await this.taskService.bulkUpdate(workspaceId, userId, body);
    return { success: true, data: result };
  }

  // ── Subtask endpoints ──

  @Post(':taskId/subtasks')
  @RequirePermission('task:update')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a subtask' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'taskId', type: String })
  @ApiResponse({ status: 201, description: 'Subtask created' })
  async createSubtask(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('taskId') taskId: string,
    @Body() body: CreateSubtaskDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const subtask = await this.taskService.createSubtask(workspaceId, userId, {
      taskId,
      title: body.title,
      assigneeId: body.assigneeId,
    });
    return { success: true, data: subtask };
  }

  @Patch(':taskId/subtasks/:subtaskId')
  @RequirePermission('task:update')
  @ApiOperation({ summary: 'Update a subtask' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'taskId', type: String })
  @ApiParam({ name: 'subtaskId', type: String })
  @ApiResponse({ status: 200, description: 'Subtask updated' })
  async updateSubtask(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('subtaskId') subtaskId: string,
    @Body() body: UpdateSubtaskDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const subtask = await this.taskService.updateSubtask(workspaceId, subtaskId, userId, body);
    return { success: true, data: subtask };
  }

  @Delete(':taskId/subtasks/:subtaskId')
  @RequirePermission('task:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a subtask' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'taskId', type: String })
  @ApiParam({ name: 'subtaskId', type: String })
  @ApiResponse({ status: 204, description: 'Subtask deleted' })
  async deleteSubtask(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('subtaskId') subtaskId: string,
  ): Promise<void> {
    await this.taskService.deleteSubtask(workspaceId, subtaskId, userId);
  }

  // ── Checklist endpoints ──

  @Post(':taskId/checklist')
  @RequirePermission('task:update')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add a checklist item to a task' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'taskId', type: String })
  @ApiResponse({ status: 201, description: 'Checklist item created' })
  async createChecklist(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('taskId') taskId: string,
    @Body() body: CreateChecklistDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const item = await this.taskService.createChecklistItem(
      workspaceId,
      taskId,
      userId,
      body.title,
    );
    return { success: true, data: item };
  }

  @Patch(':taskId/checklist/:itemId')
  @RequirePermission('task:update')
  @ApiOperation({ summary: 'Update a checklist item' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'taskId', type: String })
  @ApiParam({ name: 'itemId', type: String })
  @ApiResponse({ status: 200, description: 'Checklist item updated' })
  async updateChecklist(
    @CurrentWorkspaceId() workspaceId: string,
    @Param('itemId') itemId: string,
    @Body() body: UpdateChecklistDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const item = await this.taskService.updateChecklistItem(workspaceId, itemId, body);
    return { success: true, data: item };
  }

  @Delete(':taskId/checklist/:itemId')
  @RequirePermission('task:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a checklist item' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'taskId', type: String })
  @ApiParam({ name: 'itemId', type: String })
  @ApiResponse({ status: 204, description: 'Checklist item deleted' })
  async deleteChecklist(
    @CurrentWorkspaceId() workspaceId: string,
    @Param('itemId') itemId: string,
  ): Promise<void> {
    await this.taskService.deleteChecklistItem(workspaceId, itemId);
  }
}
