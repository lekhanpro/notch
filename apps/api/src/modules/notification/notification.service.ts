import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class NotificationService {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: {
    workspaceId: string;
    userId: string;
    type: string;
    title: string;
    body: string;
    entityType?: string;
    entityId?: string;
  }) {
    return this.prisma.notification.create({ data });
  }

  async createBulk(
    notifications: Array<{
      workspaceId: string;
      userId: string;
      type: string;
      title: string;
      body: string;
      entityType?: string;
      entityId?: string;
    }>,
  ) {
    return this.prisma.notification.createMany({ data: notifications });
  }

  async findForUser(
    workspaceId: string,
    userId: string,
    page: number,
    limit: number,
    unreadOnly: boolean,
  ) {
    const where: any = { workspaceId, userId };
    if (unreadOnly) where.readAt = null;

    const [notifications, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.notification.count({ where }),
    ]);

    return {
      data: notifications,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async getUnreadCount(workspaceId: string, userId: string): Promise<number> {
    return this.prisma.notification.count({
      where: { workspaceId, userId, readAt: null },
    });
  }

  async markRead(workspaceId: string, id: string, userId: string) {
    return this.prisma.notification.updateMany({
      where: { id, workspaceId, userId },
      data: { readAt: new Date() },
    });
  }

  async markAllRead(workspaceId: string, userId: string) {
    return this.prisma.notification.updateMany({
      where: { workspaceId, userId, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
