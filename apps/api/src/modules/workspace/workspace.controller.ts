import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Role } from '@notch/shared/rbac';
import {
  createWorkspaceSchema,
  inviteMemberSchema,
  paginationSchema,
  updateMemberRoleSchema,
  updateWorkspaceSchema,
  type CreateWorkspaceInput,
  type InviteMemberInput,
  type PaginationInput,
  type UpdateWorkspaceInput,
} from '@notch/shared/validation';
import {
  CurrentTenant,
  CurrentUserId,
  RequirePermission,
  type Tenant,
} from '../../common/access/access.decorators';
import { IdParam, ZodPipe } from '../../common/zod.pipe';
import { WorkspaceService } from './workspace.service';

@ApiTags('workspaces')
@Controller()
export class WorkspaceController {
  constructor(private readonly workspaces: WorkspaceService) {}

  @Post('workspaces')
  @ApiOperation({ summary: 'Create a workspace' })
  create(
    @CurrentUserId() userId: string,
    @Body(new ZodPipe(createWorkspaceSchema)) body: CreateWorkspaceInput,
  ) {
    return this.workspaces.create(userId, body);
  }

  @Get('workspaces')
  @ApiOperation({ summary: 'List the workspaces you belong to' })
  list(@CurrentUserId() userId: string) {
    return this.workspaces.listForUser(userId);
  }

  @Get('invites')
  @ApiOperation({ summary: 'List open invites for your verified email address' })
  pendingInvites(@CurrentUserId() userId: string) {
    return this.workspaces.pendingInvites(userId);
  }

  @Post('invites/:inviteId/accept')
  @HttpCode(200)
  @ApiOperation({ summary: 'Accept an invite' })
  accept(@CurrentUserId() userId: string, @IdParam('inviteId') inviteId: string) {
    return this.workspaces.acceptInvite(userId, inviteId);
  }

  @Get('workspaces/:workspaceId/overview')
  @RequirePermission('workspace:read')
  @ApiOperation({ summary: 'Task counts and recently changed tasks' })
  overview(@CurrentTenant() tenant: Tenant) {
    return this.workspaces.overview(tenant);
  }

  @Patch('workspaces/:workspaceId')
  @RequirePermission('workspace:update')
  @ApiOperation({ summary: 'Rename a workspace or change its address' })
  update(
    @CurrentTenant() tenant: Tenant,
    @Body(new ZodPipe(updateWorkspaceSchema)) body: UpdateWorkspaceInput,
  ) {
    return this.workspaces.update(tenant, body);
  }

  @Delete('workspaces/:workspaceId')
  @RequirePermission('workspace:delete')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a workspace (owner only)' })
  delete(@CurrentTenant() tenant: Tenant) {
    return this.workspaces.delete(tenant);
  }

  @Get('workspaces/:workspaceId/members')
  @RequirePermission('member:read')
  @ApiOperation({ summary: 'List members' })
  members(
    @CurrentTenant() tenant: Tenant,
    @Query(new ZodPipe(paginationSchema)) query: PaginationInput,
  ) {
    return this.workspaces.members(tenant, query);
  }

  @Patch('workspaces/:workspaceId/members/:memberId')
  @RequirePermission('member:update')
  @ApiOperation({ summary: "Change a member's role" })
  updateRole(
    @CurrentTenant() tenant: Tenant,
    @IdParam('memberId') memberId: string,
    @Body(new ZodPipe(updateMemberRoleSchema)) body: { role: string },
  ) {
    return this.workspaces.updateRole(tenant, memberId, body.role as Role);
  }

  @Delete('workspaces/:workspaceId/members/:memberId')
  @RequirePermission('member:delete')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a member' })
  removeMember(@CurrentTenant() tenant: Tenant, @IdParam('memberId') memberId: string) {
    return this.workspaces.removeMember(tenant, memberId);
  }

  @Get('workspaces/:workspaceId/invites')
  @RequirePermission('member:invite')
  @ApiOperation({ summary: 'List open invites of the workspace' })
  invites(@CurrentTenant() tenant: Tenant) {
    return this.workspaces.invites(tenant);
  }

  @Post('workspaces/:workspaceId/invites')
  @RequirePermission('member:invite')
  @ApiOperation({ summary: 'Invite someone by email address' })
  invite(
    @CurrentTenant() tenant: Tenant,
    @Body(new ZodPipe(inviteMemberSchema)) body: InviteMemberInput,
  ) {
    return this.workspaces.invite(tenant, body);
  }

  @Delete('workspaces/:workspaceId/invites/:inviteId')
  @RequirePermission('member:invite')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke an invite' })
  revokeInvite(@CurrentTenant() tenant: Tenant, @IdParam('inviteId') inviteId: string) {
    return this.workspaces.revokeInvite(tenant, inviteId);
  }
}
