import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Feature } from '@notch/shared/entitlements';
import { auditFilterSchema, type AuditFilterInput } from '@notch/shared/validation';
import {
  CurrentTenant,
  RequirePermission,
  type Tenant,
} from '../../common/access/access.decorators';
import { page } from '../../common/envelope.interceptor';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ZodPipe } from '../../common/zod.pipe';
import { assertEntitled } from '../billing/entitlements';

@ApiTags('audit')
@Controller('workspaces/:workspaceId/audit')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @RequirePermission('audit:read')
  @ApiOperation({ summary: 'List audit log entries (Pro plan and above)' })
  list(
    @CurrentTenant() { workspaceId }: Tenant,
    @Query(new ZodPipe(auditFilterSchema)) query: AuditFilterInput,
  ) {
    return this.prisma.withTenant(workspaceId, async (tx) => {
      await assertEntitled(tx, workspaceId, Feature.AUDIT_LOG);
      const where = {
        workspaceId,
        entityType: query.entityType,
        userId: query.userId,
        action: query.action,
      };
      const logs = await tx.auditLog.findMany({
        where,
        orderBy: { timestamp: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          before: true,
          after: true,
          timestamp: true,
          user: { select: { id: true, name: true, avatarUrl: true } },
        },
      });
      return page(logs, await tx.auditLog.count({ where }), query);
    });
  }
}
