import { SetMetadata } from '@nestjs/common';
import type { Permission } from '@notch/shared/rbac';

export const REQUIRE_PERMISSION_KEY = 'require_permission';

/**
 * Decorator that sets the required permission for a controller method.
 * Used in conjunction with the RbacGuard.
 *
 * @example
 * ```ts
 * @RequirePermission('task:create')
 * @Post()
 * create(@Body() dto: CreateTaskDto) { ... }
 * ```
 */
export const RequirePermission = (permission: Permission) =>
  SetMetadata(REQUIRE_PERMISSION_KEY, permission);
