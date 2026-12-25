import { checkEntitlement, Feature, Plan } from '@notch/shared/entitlements';
import { ALL_PERMISSIONS, canChangeMember, hasPermission, Role } from '@notch/shared/rbac';
import { createWorkspaceSchema, registerSchema } from '@notch/shared/validation';
import { describe, expect, it } from 'vitest';

describe('roles', () => {
  it('never give a lower role something a higher one lacks', () => {
    const order = [Role.GUEST, Role.MEMBER, Role.ADMIN, Role.OWNER];
    for (const permission of ALL_PERMISSIONS) {
      const has = order.map((role) => hasPermission(role, permission));
      expect({ permission, has }).toEqual({ permission, has: [...has].sort() });
    }
  });

  it('give nothing to an unknown role', () => {
    expect(hasPermission('superuser' as Role, 'task:read')).toBe(false);
  });

  it('leave the owner role to owners', () => {
    expect(canChangeMember(Role.ADMIN, Role.MEMBER, Role.ADMIN)).toBe(true);
    expect(canChangeMember(Role.ADMIN, Role.ADMIN, Role.OWNER)).toBe(false);
    expect(canChangeMember(Role.ADMIN, Role.OWNER)).toBe(false);
    expect(canChangeMember(Role.OWNER, Role.OWNER, Role.MEMBER)).toBe(true);
    expect(canChangeMember(Role.MEMBER, Role.GUEST, Role.MEMBER)).toBe(false);
  });
});

describe('entitlements', () => {
  it('allow up to the limit', () => {
    expect(checkEntitlement(Plan.FREE, Feature.MAX_PROJECTS, 2).allowed).toBe(true);
    expect(checkEntitlement(Plan.FREE, Feature.MAX_PROJECTS, 3).allowed).toBe(false);
    expect(checkEntitlement(Plan.ENTERPRISE, Feature.MAX_PROJECTS, 1e9).allowed).toBe(true);
  });

  it('refuse missing features and unknown plans', () => {
    expect(checkEntitlement(Plan.FREE, Feature.AUDIT_LOG).allowed).toBe(false);
    expect(checkEntitlement('gold' as Plan, Feature.AUDIT_LOG).allowed).toBe(false);
  });
});

describe('validation', () => {
  it('refuses slugs that would shadow a page of the web app', () => {
    for (const slug of ['login', 'api', '-x', 'a--b', 'Upper', 'a/b']) {
      expect(createWorkspaceSchema.safeParse({ name: 'Name', slug }).success).toBe(false);
    }
    expect(createWorkspaceSchema.safeParse({ name: 'Name', slug: 'acme-2' }).success).toBe(true);
  });

  it('refuses passwords that bcrypt would cut off', () => {
    const user = { name: 'Name', email: 'a@example.com' };
    expect(registerSchema.safeParse({ ...user, password: 'é'.repeat(40) }).success).toBe(false);
    expect(registerSchema.safeParse({ ...user, password: 'e'.repeat(72) }).success).toBe(true);
  });
});
