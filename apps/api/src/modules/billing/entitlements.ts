import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { checkEntitlement, type Feature, type Plan } from '@notch/shared/entitlements';
import type { Tx } from '../../common/prisma/prisma.service';

/**
 * Throws unless the workspace's plan allows one more unit of the feature. Locks
 * the workspace row, so parallel requests cannot both take the last free unit.
 */
export async function assertEntitled(
  tx: Tx,
  workspaceId: string,
  feature: Feature,
  countUsage?: () => Promise<number>,
): Promise<void> {
  const [workspace] = await tx.$queryRaw<{ plan: Plan }[]>`
    SELECT plan FROM workspaces WHERE id = ${workspaceId}::uuid FOR UPDATE`;
  if (!workspace) throw new NotFoundException('Workspace not found');

  const result = checkEntitlement(workspace.plan, feature, countUsage ? await countUsage() : 0);
  if (!result.allowed) {
    throw new ForbiddenException({ code: 'PLAN_LIMIT', message: `${result.reason}` });
  }
}

/** AI requests are written to the audit log, which makes it the usage counter. */
export function countAiQueriesThisMonth(tx: Tx, workspaceId: string): Promise<number> {
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return tx.auditLog.count({
    where: { workspaceId, entityType: 'ai', timestamp: { gte: monthStart } },
  });
}

/** Seats in use: members plus invites that can still be accepted. */
export async function countSeats(tx: Tx, workspaceId: string): Promise<number> {
  const members = await tx.workspaceMember.count({ where: { workspaceId } });
  const invites = await tx.workspaceInvite.count({
    where: { workspaceId, acceptedAt: null, expiresAt: { gt: new Date() } },
  });
  return members + invites;
}
