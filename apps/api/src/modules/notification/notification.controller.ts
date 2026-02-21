import {
  Controller,
  Get,
  Patch,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { NotificationService } from './notification.service';
import { AuthenticatedGuard } from '../../common/guards/authenticated.guard';

@ApiTags('Notifications')
@Controller('workspaces/:workspaceId/notifications')
@UseGuards(AuthenticatedGuard)
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  @ApiOperation({ summary: 'List notifications for current user' })
  async findAll(
    @Req() req: any,
    @Param('workspaceId') workspaceId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
    @Query('unreadOnly') unreadOnly?: string,
  ) {
    return this.notificationService.findForUser(
      workspaceId,
      req.session.userId,
      +page,
      +limit,
      unreadOnly === 'true',
    );
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Get unread notification count' })
  async unreadCount(@Req() req: any, @Param('workspaceId') workspaceId: string) {
    const count = await this.notificationService.getUnreadCount(
      workspaceId,
      req.session.userId,
    );
    return { count };
  }

  @Patch(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark notification as read' })
  async markRead(
    @Req() req: any,
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
  ) {
    return this.notificationService.markRead(workspaceId, id, req.session.userId);
  }

  @Patch('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark all notifications as read' })
  async markAllRead(@Req() req: any, @Param('workspaceId') workspaceId: string) {
    await this.notificationService.markAllRead(workspaceId, req.session.userId);
    return { success: true };
  }
}
