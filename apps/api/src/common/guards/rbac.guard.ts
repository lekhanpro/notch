import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { Role, hasPermission, Permission } from '@notch/shared/rbac';
import { REQUIRE_PERMISSION_KEY } from '../decorators/require-permission.decorator';

/**
 * RBAC guard that checks if the current user's workspace role
 * grants the required permission(s) set via @RequirePermission decorator.
 */
@Injectable()
export class RbacGuard implements CanActivate {
  private readonly logger = new Logger(RbacGuard.name);

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermission = this.reflector.getAllAndOverride<Permission | undefined>(
      REQUIRE_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    // If no permission is required, allow access
    if (!requiredPermission) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const memberRole = request.memberRole;

    if (!memberRole) {
      this.logger.warn('RbacGuard: No member role found on request. Was TenantMiddleware applied?');
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Access denied: no workspace role found',
      });
    }

    // Map string role to Role enum
    const role = memberRole as Role;
    const allowed = hasPermission(role, requiredPermission);

    if (!allowed) {
      this.logger.warn(
        `User with role '${role}' denied permission '${requiredPermission}' in workspace ${request.workspaceId}`,
      );
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: `You do not have the '${requiredPermission}' permission in this workspace`,
      });
    }

    return true;
  }
}
