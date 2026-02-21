import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { CommentService } from './comment.service';
import { AuthenticatedGuard } from '../../common/guards/authenticated.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

@ApiTags('Comments')
@Controller('workspaces/:workspaceId/comments')
@UseGuards(AuthenticatedGuard, RbacGuard)
export class CommentController {
  constructor(private readonly commentService: CommentService) {}

  @Post()
  @RequirePermission('comment:create')
  @ApiOperation({ summary: 'Create a comment on a task' })
  async create(
    @Req() req: any,
    @Param('workspaceId') workspaceId: string,
    @Body() body: { taskId: string; content: string; parentId?: string },
  ) {
    return this.commentService.create({
      workspaceId,
      taskId: body.taskId,
      authorId: req.session.userId,
      content: body.content,
      parentId: body.parentId ?? null,
    });
  }

  @Get('task/:taskId')
  @RequirePermission('comment:read')
  @ApiOperation({ summary: 'List comments for a task' })
  async findByTask(
    @Param('workspaceId') workspaceId: string,
    @Param('taskId') taskId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 50,
  ) {
    return this.commentService.findByTask(workspaceId, taskId, +page, +limit);
  }

  @Patch(':id')
  @RequirePermission('comment:update')
  @ApiOperation({ summary: 'Update a comment' })
  async update(
    @Req() req: any,
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
    @Body() body: { content: string },
  ) {
    return this.commentService.update(workspaceId, id, req.session.userId, body.content);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('comment:delete')
  @ApiOperation({ summary: 'Soft-delete a comment' })
  async remove(
    @Req() req: any,
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
  ) {
    await this.commentService.softDelete(workspaceId, id, req.session.userId);
  }
}
