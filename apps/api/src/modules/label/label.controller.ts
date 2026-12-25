import { Body, ConflictException, Controller, Get, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createLabelSchema, type CreateLabelInput } from '@notch/shared/validation';
import {
  CurrentTenant,
  RequirePermission,
  type Tenant,
} from '../../common/access/access.decorators';
import { isUniqueViolation, PrismaService } from '../../common/prisma/prisma.service';
import { ZodPipe } from '../../common/zod.pipe';
import { audit } from '../audit/audit';

const select = { id: true, name: true, color: true } as const;

@ApiTags('labels')
@Controller('workspaces/:workspaceId/labels')
export class LabelController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @RequirePermission('task:read')
  @ApiOperation({ summary: 'List labels' })
  list(@CurrentTenant() { workspaceId }: Tenant) {
    return this.prisma.withTenant(workspaceId, (tx) =>
      tx.label.findMany({ where: { workspaceId }, orderBy: { name: 'asc' }, select }),
    );
  }

  @Post()
  @RequirePermission('task:update')
  @ApiOperation({ summary: 'Create a label' })
  async create(
    @CurrentTenant() tenant: Tenant,
    @Body(new ZodPipe(createLabelSchema)) body: CreateLabelInput,
  ) {
    const { workspaceId } = tenant;
    try {
      return await this.prisma.withTenant(workspaceId, async (tx) => {
        const label = await tx.label.create({ data: { workspaceId, ...body }, select });
        await audit(tx, tenant, {
          action: 'created',
          entityType: 'label',
          entityId: label.id,
          after: body,
        });
        return label;
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new ConflictException({ code: 'LABEL_EXISTS', message: 'This label already exists' });
    }
  }
}
