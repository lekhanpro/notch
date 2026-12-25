import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import {
  askWorkspaceSchema,
  generateTasksSchema,
  searchSchema,
  type AskWorkspaceInput,
  type GenerateTasksInput,
} from '@notch/shared/validation';
import {
  CurrentTenant,
  RequirePermission,
  type Tenant,
} from '../../common/access/access.decorators';
import { IdParam, ZodPipe } from '../../common/zod.pipe';
import { AiService } from './ai.service';

@ApiTags('ai')
@Controller('workspaces/:workspaceId/ai')
@UseGuards(ThrottlerGuard)
@Throttle({ default: { limit: 60, ttl: 60_000 } })
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('search')
  @RequirePermission('ai:read')
  @ApiOperation({ summary: 'Search tasks and comments by keyword and meaning' })
  search(
    @CurrentTenant() tenant: Tenant,
    @Query(new ZodPipe(searchSchema)) query: { q: string; limit: number },
  ) {
    return this.ai.search(tenant, query.q, query.limit);
  }

  @Post('ask')
  @RequirePermission('ai:create')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ask a question about the workspace' })
  ask(
    @CurrentTenant() tenant: Tenant,
    @Body(new ZodPipe(askWorkspaceSchema)) body: AskWorkspaceInput,
  ) {
    return this.ai.ask(tenant, body);
  }

  @Post('generate-tasks')
  @RequirePermission('ai:create')
  @HttpCode(200)
  @ApiOperation({ summary: 'Suggest tasks for a goal' })
  generateTasks(
    @CurrentTenant() tenant: Tenant,
    @Body(new ZodPipe(generateTasksSchema)) body: GenerateTasksInput,
  ) {
    return this.ai.generateTasks(tenant, body);
  }

  @Get('duplicates/:taskId')
  @RequirePermission('ai:read')
  @ApiOperation({ summary: 'Find tasks that look like duplicates' })
  duplicates(@CurrentTenant() tenant: Tenant, @IdParam('taskId') taskId: string) {
    return this.ai.findDuplicates(tenant, taskId);
  }
}
