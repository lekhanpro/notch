import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasPermission, type Permission } from '@notch/shared/rbac';
import { uuidSchema } from '@notch/shared/validation';
import type { Request } from 'express';
import { PERMISSION_KEY, PUBLIC_KEY } from './access.decorators';
import { AccessService } from './access.service';

/**
 * Global guard, closed by default. A route needs a session unless it is @Public(),
 * and a route with :workspaceId also needs membership plus the permission it
 * declares with @RequirePermission().
 */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: AccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true; // sockets are checked in RealtimeGateway
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const userId = await this.access.userOfSession(request.session);
    if (!userId) {
      throw new UnauthorizedException({ code: 'UNAUTHENTICATED', message: 'Please sign in' });
    }
    request.userId = userId;

    const permission = this.reflector.getAllAndOverride<Permission | undefined>(
      PERMISSION_KEY,
      targets,
    );
    const workspaceId = request.params['workspaceId'];
    if (workspaceId === undefined) {
      if (permission) throw new Error('@RequirePermission needs a :workspaceId route parameter');
      return true;
    }
    if (!permission) throw new Error('A workspace route must declare @RequirePermission');

    const id = uuidSchema.safeParse(workspaceId);
    const role = id.success ? await this.access.roleIn(id.data, userId) : null;
    if (!id.success || !role) {
      // The same answer for a foreign and a missing workspace, so ids cannot be probed.
      throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    }
    if (!hasPermission(role, permission)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: `Your role (${role}) does not include ${permission}`,
      });
    }
    request.tenant = { workspaceId: id.data, userId, role };
    return true;
  }
}
