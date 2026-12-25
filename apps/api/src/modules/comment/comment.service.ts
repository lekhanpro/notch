import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { canDeleteComment } from '@notch/shared/rbac';
import type { CreateCommentInput } from '@notch/shared/validation';
import type { Tenant } from '../../common/access/access.decorators';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { SearchIndex } from '../ai/search-index.service';
import { audit } from '../audit/audit';
import { notifyAboutTask } from '../notification/notification.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { findTask } from '../task/task.service';
import { personSelect } from '../task/task.shared';

const select = {
  id: true,
  taskId: true,
  content: true,
  editedAt: true,
  createdAt: true,
  author: personSelect,
} as const;

@Injectable()
export class CommentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly index: SearchIndex,
  ) {}

  /** Comments on a task, or replies to a top-level comment on that task. */
  async create(tenant: Tenant, { taskId, content, parentId }: CreateCommentInput) {
    const { workspaceId, userId } = tenant;
    const { comment, boardId, notified } = await this.prisma.withTenant(workspaceId, async (tx) => {
      const task = await findTask(tx, workspaceId, taskId);
      if (parentId) {
        const parent = await tx.comment.findFirst({
          where: { id: parentId, workspaceId, taskId, parentId: null, deletedAt: null },
        });
        if (!parent) {
          throw new BadRequestException({
            code: 'PARENT_NOT_FOUND',
            message: 'You can only reply to a top-level comment on the same task',
          });
        }
      }
      const comment = await tx.comment.create({
        data: { workspaceId, taskId, authorId: userId, content, parentId },
        select,
      });
      await audit(tx, tenant, {
        action: 'created',
        entityType: 'comment',
        entityId: comment.id,
        after: { taskId },
      });
      await this.index.putComment(tx, workspaceId, comment, task);
      const notified = await notifyAboutTask(tx, tenant, [task.assigneeId, task.reporterId], {
        type: 'task_commented',
        title: `${comment.author.name} commented`,
        body: `New comment on "${task.title}"`,
        taskId,
      });
      return { comment, boardId: task.boardId, notified };
    });
    this.realtime.boardChanged(workspaceId, boardId, taskId);
    for (const id of notified) this.realtime.notified(workspaceId, id);
    this.index.embedPending(workspaceId);
    return { ...comment, replies: [] };
  }

  async update(tenant: Tenant, commentId: string, content: string) {
    const { workspaceId, userId } = tenant;
    const { comment, task } = await this.prisma.withTenant(workspaceId, async (tx) => {
      const { authorId, task } = await findComment(tx, workspaceId, commentId);
      if (authorId !== userId) throw new ForbiddenException('You can only edit your own comments');
      const comment = await tx.comment.update({
        where: { id: commentId },
        data: { content, editedAt: new Date() },
        select,
      });
      await audit(tx, tenant, {
        action: 'updated',
        entityType: 'comment',
        entityId: commentId,
      });
      await this.index.putComment(tx, workspaceId, comment, task);
      return { comment, task };
    });
    this.realtime.boardChanged(workspaceId, task.boardId, task.id);
    this.index.embedPending(workspaceId);
    return comment;
  }

  /** Deletes a comment and its replies. */
  async delete(tenant: Tenant, commentId: string): Promise<void> {
    const { workspaceId, userId, role } = tenant;
    const task = await this.prisma.withTenant(workspaceId, async (tx) => {
      const { authorId, task } = await findComment(tx, workspaceId, commentId);
      if (!canDeleteComment(role, authorId === userId)) {
        throw new ForbiddenException('You can only delete your own comments');
      }
      const thread = { workspaceId, OR: [{ id: commentId }, { parentId: commentId }] };
      const ids = (await tx.comment.findMany({ where: thread, select: { id: true } })).map(
        (c) => c.id,
      );
      await tx.comment.updateMany({ where: thread, data: { deletedAt: new Date() } });
      await this.index.removeComments(tx, workspaceId, ids);
      await audit(tx, tenant, {
        action: 'deleted',
        entityType: 'comment',
        entityId: commentId,
        before: { taskId: task.id, authorId },
      });
      return task;
    });
    this.realtime.boardChanged(workspaceId, task.boardId, task.id);
  }
}

async function findComment(tx: Tx, workspaceId: string, id: string) {
  const comment = await tx.comment.findFirst({
    where: { id, workspaceId, deletedAt: null, task: { deletedAt: null } },
    select: { authorId: true, task: { select: { id: true, boardId: true, projectId: true } } },
  });
  if (!comment) {
    throw new NotFoundException({ code: 'COMMENT_NOT_FOUND', message: 'Comment not found' });
  }
  return comment;
}
