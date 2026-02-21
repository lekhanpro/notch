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
import { BoardService } from './board.service';
import { AuthenticatedGuard } from '../../common/guards/authenticated.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUserId, CurrentWorkspaceId } from '../../common/decorators/current-user.decorator';

class CreateBoardDto {
  projectId!: string;
  name!: string;
  description?: string | null;
}

class UpdateBoardDto {
  name?: string;
  description?: string | null;
}

class CreateColumnDto {
  boardId!: string;
  name!: string;
  color?: string | null;
  wipLimit?: number | null;
}

class UpdateColumnDto {
  name?: string;
  color?: string | null;
  wipLimit?: number | null;
}

class ReorderColumnsDto {
  columnIds!: string[];
}

@ApiTags('boards')
@Controller('workspaces/:workspaceId/boards')
@UseGuards(AuthenticatedGuard, RbacGuard)
export class BoardController {
  constructor(private readonly boardService: BoardService) {}

  // ── Board endpoints ──

  @Post()
  @RequirePermission('board:create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new board' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiResponse({ status: 201, description: 'Board created' })
  async createBoard(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Body() body: CreateBoardDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const board = await this.boardService.createBoard(workspaceId, userId, body);
    return { success: true, data: board };
  }

  @Get()
  @RequirePermission('board:read')
  @ApiOperation({ summary: 'List boards in workspace' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiQuery({ name: 'projectId', required: false, type: String })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'List of boards' })
  async listBoards(
    @CurrentWorkspaceId() workspaceId: string,
    @Query('projectId') projectId?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ): Promise<{ success: true; data: Record<string, unknown>[]; meta: Record<string, unknown> }> {
    const result = await this.boardService.listBoards(
      workspaceId,
      projectId,
      page || 1,
      limit || 20,
    );
    return { success: true, data: result.data, meta: result.meta };
  }

  @Get(':boardId')
  @RequirePermission('board:read')
  @ApiOperation({ summary: 'Get board with columns and tasks' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'boardId', type: String })
  @ApiResponse({ status: 200, description: 'Board details with columns and tasks' })
  @ApiResponse({ status: 404, description: 'Board not found' })
  async getBoard(
    @CurrentWorkspaceId() workspaceId: string,
    @Param('boardId') boardId: string,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const board = await this.boardService.getBoardById(workspaceId, boardId);
    return { success: true, data: board };
  }

  @Patch(':boardId')
  @RequirePermission('board:update')
  @ApiOperation({ summary: 'Update a board' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'boardId', type: String })
  @ApiResponse({ status: 200, description: 'Board updated' })
  async updateBoard(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('boardId') boardId: string,
    @Body() body: UpdateBoardDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const board = await this.boardService.updateBoard(workspaceId, boardId, userId, body);
    return { success: true, data: board };
  }

  @Delete(':boardId')
  @RequirePermission('board:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a board' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'boardId', type: String })
  @ApiResponse({ status: 204, description: 'Board deleted' })
  async deleteBoard(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('boardId') boardId: string,
  ): Promise<void> {
    await this.boardService.deleteBoard(workspaceId, boardId, userId);
  }

  // ── Column endpoints ──

  @Post(':boardId/columns')
  @RequirePermission('board:manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new column in a board' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'boardId', type: String })
  @ApiResponse({ status: 201, description: 'Column created' })
  async createColumn(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('boardId') boardId: string,
    @Body() body: CreateColumnDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const column = await this.boardService.createColumn(workspaceId, userId, {
      ...body,
      boardId,
    });
    return { success: true, data: column };
  }

  @Patch(':boardId/columns/:columnId')
  @RequirePermission('board:manage')
  @ApiOperation({ summary: 'Update a column' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'boardId', type: String })
  @ApiParam({ name: 'columnId', type: String })
  @ApiResponse({ status: 200, description: 'Column updated' })
  async updateColumn(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('columnId') columnId: string,
    @Body() body: UpdateColumnDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const column = await this.boardService.updateColumn(workspaceId, columnId, userId, body);
    return { success: true, data: column };
  }

  @Delete(':boardId/columns/:columnId')
  @RequirePermission('board:manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a column (must be empty)' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'boardId', type: String })
  @ApiParam({ name: 'columnId', type: String })
  @ApiResponse({ status: 204, description: 'Column deleted' })
  async deleteColumn(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('columnId') columnId: string,
  ): Promise<void> {
    await this.boardService.deleteColumn(workspaceId, columnId, userId);
  }

  @Post(':boardId/columns/reorder')
  @RequirePermission('board:manage')
  @ApiOperation({ summary: 'Reorder columns within a board' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'boardId', type: String })
  @ApiResponse({ status: 200, description: 'Columns reordered' })
  async reorderColumns(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('boardId') boardId: string,
    @Body() body: ReorderColumnsDto,
  ): Promise<{ success: true; data: Array<{ id: string; position: number }> }> {
    const result = await this.boardService.reorderColumns(
      workspaceId,
      boardId,
      body.columnIds,
      userId,
    );
    return { success: true, data: result };
  }
}
