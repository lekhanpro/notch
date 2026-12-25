import { Body, Controller, Delete, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  createProjectSchema,
  updateProjectSchema,
  type CreateProjectInput,
  type UpdateProjectInput,
} from '@notch/shared/validation';
import {
  CurrentTenant,
  RequirePermission,
  type Tenant,
} from '../../common/access/access.decorators';
import { IdParam, ZodPipe } from '../../common/zod.pipe';
import { ProjectService } from './project.service';

@ApiTags('projects')
@Controller('workspaces/:workspaceId/projects')
export class ProjectController {
  constructor(private readonly projects: ProjectService) {}

  @Get()
  @RequirePermission('project:read')
  @ApiOperation({ summary: 'List projects with their boards and task counts' })
  list(@CurrentTenant() tenant: Tenant) {
    return this.projects.list(tenant);
  }

  @Post()
  @RequirePermission('project:create')
  @ApiOperation({ summary: 'Create a project' })
  create(
    @CurrentTenant() tenant: Tenant,
    @Body(new ZodPipe(createProjectSchema)) body: CreateProjectInput,
  ) {
    return this.projects.create(tenant, body);
  }

  @Patch(':projectId')
  @RequirePermission('project:update')
  @ApiOperation({ summary: 'Update a project' })
  update(
    @CurrentTenant() tenant: Tenant,
    @IdParam('projectId') projectId: string,
    @Body(new ZodPipe(updateProjectSchema)) body: UpdateProjectInput,
  ) {
    return this.projects.update(tenant, projectId, body);
  }

  @Delete(':projectId')
  @RequirePermission('project:delete')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a project with its boards and tasks' })
  delete(@CurrentTenant() tenant: Tenant, @IdParam('projectId') projectId: string) {
    return this.projects.delete(tenant, projectId);
  }
}
