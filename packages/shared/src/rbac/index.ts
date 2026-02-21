// ── RBAC Permission System ──

export enum Role {
  OWNER = 'owner',
  ADMIN = 'admin',
  MEMBER = 'member',
  GUEST = 'guest',
}

export enum Resource {
  WORKSPACE = 'workspace',
  PROJECT = 'project',
  BOARD = 'board',
  TASK = 'task',
  COMMENT = 'comment',
  BILLING = 'billing',
  AUDIT = 'audit',
  AI = 'ai',
  MEMBER = 'member',
}

export enum Action {
  CREATE = 'create',
  READ = 'read',
  UPDATE = 'update',
  DELETE = 'delete',
  MANAGE = 'manage',
  ASSIGN = 'assign',
  INVITE = 'invite',
  EXPORT = 'export',
}

export type Permission = `${Resource}:${Action}`;

export const ALL_PERMISSIONS: Permission[] = Object.values(Resource).flatMap((r) =>
  Object.values(Action).map((a) => `${r}:${a}` as Permission),
);

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  [Role.OWNER]: ALL_PERMISSIONS,

  [Role.ADMIN]: [
    // Workspace
    'workspace:read',
    'workspace:update',
    // Members
    'member:read',
    'member:invite',
    'member:update',
    'member:delete',
    // Projects
    'project:create',
    'project:read',
    'project:update',
    'project:delete',
    'project:manage',
    // Boards
    'board:create',
    'board:read',
    'board:update',
    'board:delete',
    'board:manage',
    // Tasks
    'task:create',
    'task:read',
    'task:update',
    'task:delete',
    'task:assign',
    'task:manage',
    // Comments
    'comment:create',
    'comment:read',
    'comment:update',
    'comment:delete',
    // Audit
    'audit:read',
    'audit:export',
    // AI
    'ai:read',
    'ai:create',
  ],

  [Role.MEMBER]: [
    'workspace:read',
    'member:read',
    'project:read',
    'project:create',
    'board:read',
    'board:create',
    'task:create',
    'task:read',
    'task:update',
    'task:assign',
    'comment:create',
    'comment:read',
    'comment:update',
    'ai:read',
    'ai:create',
  ],

  [Role.GUEST]: [
    'workspace:read',
    'project:read',
    'board:read',
    'task:read',
    'comment:read',
    'comment:create',
  ],
};

export function hasPermission(role: Role, permission: Permission): boolean {
  const permissions = ROLE_PERMISSIONS[role];
  if (!permissions) return false;
  return permissions.includes(permission);
}

export function hasAnyPermission(role: Role, permissions: Permission[]): boolean {
  return permissions.some((p) => hasPermission(role, p));
}

export function hasAllPermissions(role: Role, permissions: Permission[]): boolean {
  return permissions.every((p) => hasPermission(role, p));
}

// ── Custom Roles (Business/Enterprise) ──

export interface CustomRole {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  permissions: Permission[];
  isSystem: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export function hasCustomRolePermission(customRole: CustomRole, permission: Permission): boolean {
  return customRole.permissions.includes(permission);
}
