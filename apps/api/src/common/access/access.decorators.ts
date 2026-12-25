import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission, Role } from '@notch/shared/rbac';
import type { Request } from 'express';

declare module 'express-session' {
  interface SessionData {
    userId?: string;
    sessionVersion?: number;
    oauthState?: string;
  }
}

/** The workspace a request may act in, set by AccessGuard after checking membership. */
export interface Tenant {
  workspaceId: string;
  userId: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- the way Express types are extended
  namespace Express {
    interface Request {
      userId?: string;
      tenant?: Tenant;
    }
  }
}

export const PUBLIC_KEY = 'access:public';
export const PERMISSION_KEY = 'access:permission';

/** Opens a route to visitors without a session. Every other route requires one. */
export const Public = () => SetMetadata(PUBLIC_KEY, true);

/** The permission a member needs. Mandatory on every route with a :workspaceId. */
export const RequirePermission = (permission: Permission) =>
  SetMetadata(PERMISSION_KEY, permission);

export const CurrentUserId = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const { userId } = ctx.switchToHttp().getRequest<Request>();
  if (!userId) throw new Error('CurrentUserId used on a public route');
  return userId;
});

export const CurrentTenant = createParamDecorator((_: unknown, ctx: ExecutionContext): Tenant => {
  const { tenant } = ctx.switchToHttp().getRequest<Request>();
  if (!tenant) throw new Error('CurrentTenant used on a route without :workspaceId');
  return tenant;
});
