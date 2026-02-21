import { Injectable, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class CommentService {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: {
    workspaceId: string;
    taskId: string;
    authorId: string;
    content: string;
    parentId: string | null;
  }) {
    return this.prisma.executeInTenantContext(data.workspaceId, async (tx) => {
      return tx.comment.create({
        data: {
          workspaceId: data.workspaceId,
          taskId: data.taskId,
          authorId: data.authorId,
          content: data.content,
          parentId: data.parentId,
        },
        include: {
          author: { select: { id: true, name: true, avatarUrl: true } },
        },
      });
    });
  }

  async findByTask(workspaceId: string, taskId: string, page: number, limit: number) {
    return this.prisma.executeInTenantContext(workspaceId, async (tx) => {
      const [comments, total] = await Promise.all([
        tx.comment.findMany({
          where: { taskId, workspaceId, deletedAt: null, parentId: null },
          include: {
            author: { select: { id: true, name: true, avatarUrl: true } },
            replies: {
              where: { deletedAt: null },
              include: {
                author: { select: { id: true, name: true, avatarUrl: true } },
              },
              orderBy: { createdAt: 'asc' },
            },
          },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
        tx.comment.count({
          where: { taskId, workspaceId, deletedAt: null, parentId: null },
        }),
      ]);

      return {
        data: comments,
        meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      };
    });
  }

  async update(workspaceId: string, id: string, userId: string, content: string) {
    return this.prisma.executeInTenantContext(workspaceId, async (tx) => {
      const comment = await tx.comment.findFirst({ where: { id, workspaceId } });
      if (!comment) throw new NotFoundException('Comment not found');
      if (comment.authorId !== userId) throw new ForbiddenException('Can only edit own comments');

      return tx.comment.update({
        where: { id },
        data: { content, editedAt: new Date() },
        include: {
          author: { select: { id: true, name: true, avatarUrl: true } },
        },
      });
    });
  }

  async softDelete(workspaceId: string, id: string, userId: string) {
    return this.prisma.executeInTenantContext(workspaceId, async (tx) => {
      const comment = await tx.comment.findFirst({ where: { id, workspaceId } });
      if (!comment) throw new NotFoundException('Comment not found');
      if (comment.authorId !== userId) throw new ForbiddenException('Can only delete own comments');

      return tx.comment.update({
        where: { id },
        data: { deletedAt: new Date() },
      });
    });
  }
}
