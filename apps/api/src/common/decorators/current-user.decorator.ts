import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

/**
 * Parameter decorator that extracts the current user's ID from the request.
 *
 * @example
 * ```ts
 * @Get('me')
 * getProfile(@CurrentUserId() userId: string) { ... }
 * ```
 */
export const CurrentUserId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest<Request>();
    return request.userId || request.session?.userId || '';
  },
);

/**
 * Parameter decorator that extracts the current workspace ID from the request.
 */
export const CurrentWorkspaceId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest<Request>();
    return request.workspaceId || '';
  },
);

/**
 * Parameter decorator that extracts the current member role from the request.
 */
export const CurrentMemberRole = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest<Request>();
    return request.memberRole || '';
  },
);
