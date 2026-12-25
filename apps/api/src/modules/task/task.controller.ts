import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  assignTaskSchema,
  bulkUpdateTasksSchema,
  createSubtaskSchema,
  createTaskSchema,
  moveTaskSchema,
  taskFilterSchema,
  updateSubtaskSchema,
  updateTaskSchema,
  type BulkUpdateTasksInput,
  type CreateSubtaskInput,
  type CreateTaskInput,
  type MoveTaskInput,
  type TaskFilterInput,
  type UpdateSubtaskInput,
  type UpdateTaskInput,
} from '@notch/shared/validation';
import {
  CurrentTenant,
  RequirePermission,
  type Tenant,
} from '../../common/access/access.decorators';
import { IdParam, ZodPipe } from '../../common/zod.pipe';
import { TaskService } from './task.service';

@ApiTags('tasks')
@Controller('workspaces/:workspaceId/tasks')
export class TaskController {
  constructor(private readonly tasks: TaskService) {}

  @Post()
  @RequirePermission('task:create')
  @ApiOperation({ summary: 'Create a task at the end of a column' })
  create(
    @CurrentTenant() tenant: Tenant,
    @Body(new ZodPipe(createTaskSchema)) body: CreateTaskInput,
  ) {
    return this.tasks.create(tenant, body);
  }

  @Get()
  @RequirePermission('task:read')
  @ApiOperation({ summary: 'List tasks with filters, sorting and pagination' })
  list(
    @CurrentTenant() tenant: Tenant,
    @Query(new ZodPipe(taskFilterSchema)) query: TaskFilterInput,
  ) {
    return this.tasks.list(tenant, query);
  }

  @Post('bulk-update')
  @RequirePermission('task:update')
  @HttpCode(200)
  @ApiOperation({ summary: 'Move, assign or prioritise several tasks at once' })
  bulkUpdate(
    @CurrentTenant() tenant: Tenant,
    @Body(new ZodPipe(bulkUpdateTasksSchema)) body: BulkUpdateTasksInput,
  ) {
    return this.tasks.bulkUpdate(tenant, body);
  }

  @Get(':taskId')
  @RequirePermission('task:read')
  @ApiOperation({ summary: 'Get a task with subtasks, checklist and comments' })
  get(@CurrentTenant() tenant: Tenant, @IdParam('taskId') taskId: string) {
    return this.tasks.get(tenant, taskId);
  }

  @Patch(':taskId')
  @RequirePermission('task:update')
  @ApiOperation({ summary: 'Update a task' })
  update(
    @CurrentTenant() tenant: Tenant,
    @IdParam('taskId') taskId: string,
    @Body(new ZodPipe(updateTaskSchema)) body: UpdateTaskInput,
  ) {
    return this.tasks.update(tenant, taskId, body);
  }

  @Delete(':taskId')
  @RequirePermission('task:delete')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a task' })
  delete(@CurrentTenant() tenant: Tenant, @IdParam('taskId') taskId: string) {
    return this.tasks.delete(tenant, taskId);
  }

  @Post(':taskId/move')
  @RequirePermission('task:update')
  @HttpCode(200)
  @ApiOperation({ summary: 'Move a task to an index of a column on its board' })
  move(
    @CurrentTenant() tenant: Tenant,
    @IdParam('taskId') taskId: string,
    @Body(new ZodPipe(moveTaskSchema)) body: MoveTaskInput,
  ) {
    return this.tasks.move(tenant, taskId, body);
  }

  @Post(':taskId/assign')
  @RequirePermission('task:assign')
  @HttpCode(200)
  @ApiOperation({ summary: 'Assign or unassign a task' })
  assign(
    @CurrentTenant() tenant: Tenant,
    @IdParam('taskId') taskId: string,
    @Body(new ZodPipe(assignTaskSchema)) body: { assigneeId: string | null },
  ) {
    return this.tasks.update(tenant, taskId, body);
  }

  @Post(':taskId/subtasks')
  @RequirePermission('task:update')
  @ApiOperation({ summary: 'Add a subtask' })
  addSubtask(
    @CurrentTenant() tenant: Tenant,
    @IdParam('taskId') taskId: string,
    @Body(new ZodPipe(createSubtaskSchema)) body: CreateSubtaskInput,
  ) {
    return this.tasks.addItem(tenant, 'subtask', taskId, body);
  }

  @Patch(':taskId/subtasks/:itemId')
  @RequirePermission('task:update')
  @ApiOperation({ summary: 'Rename or complete a subtask' })
  updateSubtask(
    @CurrentTenant() tenant: Tenant,
    @IdParam('taskId') taskId: string,
    @IdParam('itemId') itemId: string,
    @Body(new ZodPipe(updateSubtaskSchema)) body: UpdateSubtaskInput,
  ) {
    return this.tasks.updateItem(tenant, 'subtask', taskId, itemId, body);
  }

  @Delete(':taskId/subtasks/:itemId')
  @RequirePermission('task:update')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a subtask' })
  deleteSubtask(
    @CurrentTenant() tenant: Tenant,
    @IdParam('taskId') taskId: string,
    @IdParam('itemId') itemId: string,
  ) {
    return this.tasks.deleteItem(tenant, 'subtask', taskId, itemId);
  }

  @Post(':taskId/checklist')
  @RequirePermission('task:update')
  @ApiOperation({ summary: 'Add a checklist item' })
  addChecklistItem(
    @CurrentTenant() tenant: Tenant,
    @IdParam('taskId') taskId: string,
    @Body(new ZodPipe(createSubtaskSchema.pick({ title: true }))) body: { title: string },
  ) {
    return this.tasks.addItem(tenant, 'checklist_item', taskId, body);
  }

  @Patch(':taskId/checklist/:itemId')
  @RequirePermission('task:update')
  @ApiOperation({ summary: 'Rename or complete a checklist item' })
  updateChecklistItem(
    @CurrentTenant() tenant: Tenant,
    @IdParam('taskId') taskId: string,
    @IdParam('itemId') itemId: string,
    @Body(new ZodPipe(updateSubtaskSchema)) body: UpdateSubtaskInput,
  ) {
    return this.tasks.updateItem(tenant, 'checklist_item', taskId, itemId, body);
  }

  @Delete(':taskId/checklist/:itemId')
  @RequirePermission('task:update')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a checklist item' })
  deleteChecklistItem(
    @CurrentTenant() tenant: Tenant,
    @IdParam('taskId') taskId: string,
    @IdParam('itemId') itemId: string,
  ) {
    return this.tasks.deleteItem(tenant, 'checklist_item', taskId, itemId);
  }
}
