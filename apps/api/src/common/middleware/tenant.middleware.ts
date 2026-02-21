import { Injectable, NestMiddleware, ForbiddenException, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Express session type augmentation for Notch session data.
 */
declare module 'express-session' {
  interface SessionData {
    userId?: string;
    email?: string;
  }
}

/**
 * Request type augmentation to include workspace and user context.
 */
declare module 'express' {
  interface Request {
    workspaceId?: string;
    userId?: string;
    memberRole?: string;
  }
}

/**
 * Tenant middleware extracts workspace context from route params or headers,
 * verifies the authenticated user is a member of that workspace,
 * and attaches the workspaceId and memberRole to the request object.
 */
@Injectable()
export class TenantMiddleware implements NestMiddleware {
  private readonly logger = new Logger(TenantMiddleware.name);

  constructor(private readonly prisma: PrismaService) {}

  async use(req: Request, _res: Response, next: NextFunction): Promise<void> {
    const userId = req.session?.userId;
    if (!userId) {
      throw new ForbiddenException({
        code: 'UNAUTHENTICATED',
        message: 'Authentication required',
      });
    }

    // Extract workspaceId from route params or header
    const workspaceId =
      (req.params as Record<string, string>)['workspaceId'] ||
      req.headers['x-workspace-id'] as string;

    if (!workspaceId) {
      throw new ForbiddenException({
        code: 'WORKSPACE_REQUIRED',
        message: 'Workspace ID is required. Provide it as a route param or X-Workspace-Id header.',
      });
    }

    // Verify UUID format
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(workspaceId)) {
      throw new ForbiddenException({
        code: 'INVALID_WORKSPACE_ID',
        message: 'Invalid workspace ID format',
      });
    }

    // Verify user is a member of this workspace
    const membership = await this.prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId,
        },
      },
      select: {
        role: true,
        workspace: {
          select: {
            deletedAt: true,
          },
        },
      },
    });

    if (!membership) {
      this.logger.warn(
        `User ${userId} attempted to access workspace ${workspaceId} without membership`,
      );
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'You are not a member of this workspace',
      });
    }

    if (membership.workspace.deletedAt !== null) {
      throw new ForbiddenException({
        code: 'WORKSPACE_DELETED',
        message: 'This workspace has been deleted',
      });
    }

    // Attach tenant context to request
    req.workspaceId = workspaceId;
    req.userId = userId;
    req.memberRole = membership.role;

    next();
  }
}
