import { Controller, Get, HttpCode, Patch, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { paginationSchema, type PaginationInput } from '@notch/shared/validation';
import {
  CurrentTenant,
  RequirePermission,
  type Tenant,
} from '../../common/access/access.decorators';
import { IdParam, ZodPipe } from '../../common/zod.pipe';
import { NotificationService } from './notification.service';

@ApiTags('notifications')
@Controller('workspaces/:workspaceId/notifications')
@RequirePermission('workspace:read')
export class NotificationController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  @ApiOperation({ summary: 'List your notifications in this workspace' })
  list(
    @CurrentTenant() tenant: Tenant,
    @Query(new ZodPipe(paginationSchema)) query: PaginationInput,
  ) {
    return this.notifications.list(tenant, query);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Count your unread notifications' })
  async unreadCount(@CurrentTenant() tenant: Tenant) {
    return { count: await this.notifications.unreadCount(tenant) };
  }

  // Before :id/read, which would otherwise match first.
  @Patch('read-all')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark all your notifications as read' })
  readAll(@CurrentTenant() tenant: Tenant) {
    return this.notifications.markRead(tenant);
  }

  @Patch(':id/read')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark one notification as read' })
  read(@CurrentTenant() tenant: Tenant, @IdParam('id') id: string) {
    return this.notifications.markRead(tenant, id);
  }
}
