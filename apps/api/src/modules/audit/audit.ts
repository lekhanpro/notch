import type { Prisma } from '../../generated/prisma/client';
import type { Tenant } from '../../common/access/access.decorators';
import type { Tx } from '../../common/prisma/prisma.service';

export interface AuditEntry {
  action: 'created' | 'updated' | 'deleted' | 'moved' | 'reordered' | 'queried';
  entityType:
    | 'workspace'
    | 'member'
    | 'invite'
    | 'project'
    | 'board'
    | 'column'
    | 'label'
    | 'task'
    | 'subtask'
    | 'checklist_item'
    | 'comment'
    | 'ai';
  entityId: string;
  before?: Prisma.InputJsonObject;
  after?: Prisma.InputJsonObject;
}

/** Records a change in the transaction that makes it: both happen or neither does. */
export async function audit(
  tx: Tx,
  { workspaceId, userId }: Pick<Tenant, 'workspaceId' | 'userId'>,
  entry: AuditEntry,
): Promise<void> {
  await tx.auditLog.create({ data: { workspaceId, userId, ...entry } });
}
