import { Injectable } from '@nestjs/common';
import type { NotificationDto } from '@notch/shared/types';
import type { PaginationInput } from '@notch/shared/validation';
import type { Tenant } from '../../common/access/access.decorators';
import { page } from '../../common/envelope.interceptor';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';

/** Records notifications about a task for everyone but the person who caused them. */
export async function notifyAboutTask(
  tx: Tx,
  { workspaceId, userId }: Pick<Tenant, 'workspaceId' | 'userId'>,
  recipients: Array<string | null>,
  notice: { type: NotificationDto['type']; title: string; body: string; taskId: string },
): Promise<string[]> {
  const candidates = [...new Set(recipients)].filter((id): id is string => !!id && id !== userId);
  if (candidates.length === 0) return [];
  // A former member may still be the reporter of a task.
  const members = await tx.workspaceMember.findMany({
    where: { workspaceId, userId: { in: candidates } },
    select: { userId: true },
  });
  const { taskId, ...content } = notice;
  await tx.notification.createMany({
    data: members.map((m) => ({
      workspaceId,
      userId: m.userId,
      ...content,
      entityType: 'task',
      entityId: taskId,
    })),
  });
  return members.map((m) => m.userId);
}

@Injectable()
export class NotificationService {
  constructor(private readonly prisma: PrismaService) {}

  list({ workspaceId, userId }: Tenant, query: PaginationInput) {
    const where = { workspaceId, userId };
    return this.prisma.withTenant(workspaceId, async (tx) => {
      const notifications = await tx.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        omit: { workspaceId: true, userId: true },
      });
      const tasks = await tx.task.findMany({
        where: {
          workspaceId,
          deletedAt: null,
          id: { in: notifications.flatMap((n) => n.entityId ?? []) },
        },
        select: { id: true, boardId: true },
      });
      const boardOf = new Map(tasks.map((t) => [t.id, t.boardId]));
      return page(
        notifications.map((n) => ({ ...n, boardId: boardOf.get(n.entityId ?? '') ?? null })),
        await tx.notification.count({ where }),
        query,
      );
    });
  }

  unreadCount({ workspaceId, userId }: Tenant): Promise<number> {
    return this.prisma.withTenant(workspaceId, (tx) =>
      tx.notification.count({ where: { workspaceId, userId, readAt: null } }),
    );
  }

  /** Marks one notification of the user as read, or all of them. */
  async markRead({ workspaceId, userId }: Tenant, id?: string): Promise<void> {
    await this.prisma.withTenant(workspaceId, (tx) =>
      tx.notification.updateMany({
        where: { workspaceId, userId, id, readAt: null },
        data: { readAt: new Date() },
      }),
    );
  }
}
