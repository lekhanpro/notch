import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam, ApiQuery } from '@nestjs/swagger';
import { WorkspaceService } from './workspace.service';
import { AuthenticatedGuard } from '../../common/guards/authenticated.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUserId, CurrentWorkspaceId } from '../../common/decorators/current-user.decorator';

class CreateWorkspaceDto {
  name!: string;
  slug!: string;
}

class UpdateWorkspaceDto {
  name?: string;
  slug?: string;
  logoUrl?: string | null;
}

class InviteMemberDto {
  email!: string;
  role!: string;
}

class UpdateMemberRoleDto {
  role!: string;
}

class PaginationDto {
  page?: number;
  limit?: number;
}

@ApiTags('workspaces')
@Controller('workspaces')
@UseGuards(AuthenticatedGuard)
export class WorkspaceController {
  constructor(private readonly workspaceService: WorkspaceService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new workspace' })
  @ApiResponse({ status: 201, description: 'Workspace created' })
  @ApiResponse({ status: 409, description: 'Slug already taken' })
  async create(
    @Body() body: CreateWorkspaceDto,
    @CurrentUserId() userId: string,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const workspace = await this.workspaceService.create(userId, {
      name: body.name,
      slug: body.slug,
    });

    return { success: true, data: workspace };
  }

  @Get()
  @ApiOperation({ summary: 'List workspaces the current user belongs to' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'List of workspaces' })
  async list(
    @CurrentUserId() userId: string,
    @Query() query: PaginationDto,
  ): Promise<{ success: true; data: Record<string, unknown>[]; meta: Record<string, unknown> }> {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const result = await this.workspaceService.listForUser(userId, page, limit);

    return { success: true, data: result.data, meta: result.meta };
  }

  @Get(':workspaceId')
  @UseGuards(RbacGuard)
  @RequirePermission('workspace:read')
  @ApiOperation({ summary: 'Get workspace details' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiResponse({ status: 200, description: 'Workspace details' })
  @ApiResponse({ status: 404, description: 'Workspace not found' })
  async getById(
    @CurrentWorkspaceId() workspaceId: string,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const workspace = await this.workspaceService.getById(workspaceId);
    return { success: true, data: workspace };
  }

  @Patch(':workspaceId')
  @UseGuards(RbacGuard)
  @RequirePermission('workspace:update')
  @ApiOperation({ summary: 'Update workspace details' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiResponse({ status: 200, description: 'Workspace updated' })
  async update(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Body() body: UpdateWorkspaceDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const workspace = await this.workspaceService.update(workspaceId, userId, body);
    return { success: true, data: workspace };
  }

  @Delete(':workspaceId')
  @UseGuards(RbacGuard)
  @RequirePermission('workspace:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a workspace (owner only)' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiResponse({ status: 204, description: 'Workspace deleted' })
  async delete(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
  ): Promise<void> {
    await this.workspaceService.delete(workspaceId, userId);
  }

  @Get(':workspaceId/members')
  @UseGuards(RbacGuard)
  @RequirePermission('member:read')
  @ApiOperation({ summary: 'List workspace members' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiResponse({ status: 200, description: 'List of members' })
  async getMembers(
    @CurrentWorkspaceId() workspaceId: string,
    @Query() query: PaginationDto,
  ): Promise<{ success: true; data: Record<string, unknown>[]; meta: Record<string, unknown> }> {
    const page = query.page || 1;
    const limit = query.limit || 50;
    const result = await this.workspaceService.getMembers(workspaceId, page, limit);

    return { success: true, data: result.data, meta: result.meta };
  }

  @Post(':workspaceId/invite')
  @UseGuards(RbacGuard)
  @RequirePermission('member:invite')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Invite a user to the workspace' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiResponse({ status: 201, description: 'Invite sent' })
  @ApiResponse({ status: 409, description: 'Already a member or invite exists' })
  async inviteMember(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Body() body: InviteMemberDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const invite = await this.workspaceService.inviteMember(workspaceId, userId, body);
    return { success: true, data: invite };
  }

  @Patch(':workspaceId/members/:memberId/role')
  @UseGuards(RbacGuard)
  @RequirePermission('member:update')
  @ApiOperation({ summary: "Update a member's role" })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'memberId', type: String })
  @ApiResponse({ status: 200, description: 'Role updated' })
  async updateMemberRole(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('memberId') memberId: string,
    @Body() body: UpdateMemberRoleDto,
  ): Promise<{ success: true; data: Record<string, unknown> }> {
    const member = await this.workspaceService.updateMemberRole(
      workspaceId,
      memberId,
      body.role,
      userId,
    );
    return { success: true, data: member };
  }

  @Delete(':workspaceId/members/:memberId')
  @UseGuards(RbacGuard)
  @RequirePermission('member:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a member from the workspace' })
  @ApiParam({ name: 'workspaceId', type: String })
  @ApiParam({ name: 'memberId', type: String })
  @ApiResponse({ status: 204, description: 'Member removed' })
  async removeMember(
    @CurrentWorkspaceId() workspaceId: string,
    @CurrentUserId() userId: string,
    @Param('memberId') memberId: string,
  ): Promise<void> {
    await this.workspaceService.removeMember(workspaceId, memberId, userId);
  }
}
