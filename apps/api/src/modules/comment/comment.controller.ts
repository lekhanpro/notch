import { Body, Controller, Delete, HttpCode, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  createCommentSchema,
  updateCommentSchema,
  type CreateCommentInput,
} from '@notch/shared/validation';
import {
  CurrentTenant,
  RequirePermission,
  type Tenant,
} from '../../common/access/access.decorators';
import { IdParam, ZodPipe } from '../../common/zod.pipe';
import { CommentService } from './comment.service';

/** Whoever may write comments may edit and delete their own; the service checks authorship. */
@ApiTags('comments')
@Controller('workspaces/:workspaceId/comments')
@RequirePermission('comment:create')
export class CommentController {
  constructor(private readonly comments: CommentService) {}

  @Post()
  @ApiOperation({ summary: 'Comment on a task or reply to a comment' })
  create(
    @CurrentTenant() tenant: Tenant,
    @Body(new ZodPipe(createCommentSchema)) body: CreateCommentInput,
  ) {
    return this.comments.create(tenant, body);
  }

  @Patch(':commentId')
  @ApiOperation({ summary: 'Edit your comment' })
  update(
    @CurrentTenant() tenant: Tenant,
    @IdParam('commentId') commentId: string,
    @Body(new ZodPipe(updateCommentSchema)) body: { content: string },
  ) {
    return this.comments.update(tenant, commentId, body.content);
  }

  @Delete(':commentId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete your comment, or any comment as an admin' })
  delete(@CurrentTenant() tenant: Tenant, @IdParam('commentId') commentId: string) {
    return this.comments.delete(tenant, commentId);
  }
}
