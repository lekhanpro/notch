import { Injectable } from '@nestjs/common';
import type { Role } from '@notch/shared/rbac';
import { PrismaService } from '../prisma/prisma.service';

/** Answers who someone is and where they belong, for HTTP requests and sockets alike. */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  /** The user of a session, or null if it was revoked or the user is gone. */
  async userOfSession(session: {
    userId?: string;
    sessionVersion?: number;
  }): Promise<string | null> {
    if (!session.userId) return null;
    const user = await this.prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, sessionVersion: true },
    });
    return user && user.sessionVersion === session.sessionVersion ? user.id : null;
  }

  /** The user's role in a workspace, or null if they are no member or it was deleted. */
  async roleIn(workspaceId: string, userId: string): Promise<Role | null> {
    const member = await this.prisma.withUser(userId, (tx) =>
      tx.workspaceMember.findFirst({
        where: { workspaceId, userId, workspace: { deletedAt: null } },
        select: { role: true },
      }),
    );
    return (member?.role as Role) ?? null;
  }
}
