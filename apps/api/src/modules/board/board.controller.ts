import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  boardFilterSchema,
  createBoardSchema,
  createColumnSchema,
  reorderColumnsSchema,
  updateBoardSchema,
  updateColumnSchema,
  type BoardFilterInput,
  type CreateBoardInput,
  type CreateColumnInput,
  type UpdateBoardInput,
  type UpdateColumnInput,
} from '@notch/shared/validation';
import {
  CurrentTenant,
  RequirePermission,
  type Tenant,
} from '../../common/access/access.decorators';
import { IdParam, ZodPipe } from '../../common/zod.pipe';
import { BoardService } from './board.service';

@ApiTags('boards')
@Controller('workspaces/:workspaceId/boards')
export class BoardController {
  constructor(private readonly boards: BoardService) {}

  @Post()
  @RequirePermission('board:create')
  @ApiOperation({ summary: 'Create a board with the default columns' })
  create(
    @CurrentTenant() tenant: Tenant,
    @Body(new ZodPipe(createBoardSchema)) body: CreateBoardInput,
  ) {
    return this.boards.create(tenant, body);
  }

  @Get()
  @RequirePermission('board:read')
  @ApiOperation({ summary: 'List boards' })
  list(
    @CurrentTenant() tenant: Tenant,
    @Query(new ZodPipe(boardFilterSchema)) query: BoardFilterInput,
  ) {
    return this.boards.list(tenant, query);
  }

  @Get(':boardId')
  @RequirePermission('board:read')
  @ApiOperation({ summary: 'Get a board with its columns and tasks' })
  get(@CurrentTenant() tenant: Tenant, @IdParam('boardId') boardId: string) {
    return this.boards.get(tenant, boardId);
  }

  @Patch(':boardId')
  @RequirePermission('board:update')
  @ApiOperation({ summary: 'Update a board' })
  update(
    @CurrentTenant() tenant: Tenant,
    @IdParam('boardId') boardId: string,
    @Body(new ZodPipe(updateBoardSchema)) body: UpdateBoardInput,
  ) {
    return this.boards.update(tenant, boardId, body);
  }

  @Delete(':boardId')
  @RequirePermission('board:delete')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a board with its tasks' })
  delete(@CurrentTenant() tenant: Tenant, @IdParam('boardId') boardId: string) {
    return this.boards.delete(tenant, boardId);
  }

  @Post(':boardId/columns')
  @RequirePermission('board:manage')
  @ApiOperation({ summary: 'Add a column' })
  createColumn(
    @CurrentTenant() tenant: Tenant,
    @IdParam('boardId') boardId: string,
    @Body(new ZodPipe(createColumnSchema)) body: CreateColumnInput,
  ) {
    return this.boards.createColumn(tenant, boardId, body);
  }

  @Post(':boardId/columns/reorder')
  @RequirePermission('board:manage')
  @HttpCode(204)
  @ApiOperation({ summary: 'Put the columns in a new order' })
  reorderColumns(
    @CurrentTenant() tenant: Tenant,
    @IdParam('boardId') boardId: string,
    @Body(new ZodPipe(reorderColumnsSchema)) body: { columnIds: string[] },
  ) {
    return this.boards.reorderColumns(tenant, boardId, body.columnIds);
  }

  @Patch(':boardId/columns/:columnId')
  @RequirePermission('board:manage')
  @ApiOperation({ summary: 'Update a column' })
  updateColumn(
    @CurrentTenant() tenant: Tenant,
    @IdParam('boardId') boardId: string,
    @IdParam('columnId') columnId: string,
    @Body(new ZodPipe(updateColumnSchema)) body: UpdateColumnInput,
  ) {
    return this.boards.updateColumn(tenant, boardId, columnId, body);
  }

  @Delete(':boardId/columns/:columnId')
  @RequirePermission('board:manage')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an empty column' })
  deleteColumn(
    @CurrentTenant() tenant: Tenant,
    @IdParam('boardId') boardId: string,
    @IdParam('columnId') columnId: string,
  ) {
    return this.boards.deleteColumn(tenant, boardId, columnId);
  }
}
