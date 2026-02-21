import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { AiService } from './ai.service';
import { AuthenticatedGuard } from '../../common/guards/authenticated.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

@ApiTags('AI')
@Controller('workspaces/:workspaceId/ai')
@UseGuards(AuthenticatedGuard, RbacGuard)
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('ask')
  @RequirePermission('ai:create')
  @ApiOperation({ summary: 'Ask a question about the workspace' })
  async askWorkspace(
    @Req() req: any,
    @Param('workspaceId') workspaceId: string,
    @Body() body: { query: string; projectId?: string },
  ) {
    return this.aiService.askWorkspace(
      workspaceId,
      req.session.userId,
      body.query,
      body.projectId,
    );
  }

  @Post('summarize')
  @RequirePermission('ai:create')
  @ApiOperation({ summary: 'Summarize project status' })
  async summarizeProject(
    @Param('workspaceId') workspaceId: string,
    @Body() body: { projectId: string },
  ) {
    return this.aiService.summarizeProject(workspaceId, body.projectId);
  }

  @Post('generate-tasks')
  @RequirePermission('ai:create')
  @ApiOperation({ summary: 'Generate task breakdown from a goal' })
  async generateTasks(
    @Param('workspaceId') workspaceId: string,
    @Body() body: { goal: string; projectId: string; boardId: string },
  ) {
    return this.aiService.generateTasks(workspaceId, body.goal, body.projectId, body.boardId);
  }

  @Get('search')
  @RequirePermission('ai:read')
  @ApiOperation({ summary: 'Semantic search across workspace' })
  async semanticSearch(
    @Param('workspaceId') workspaceId: string,
    @Query('q') query: string,
    @Query('limit') limit = 10,
  ) {
    return this.aiService.semanticSearch(workspaceId, query, +limit);
  }

  @Post('detect-duplicates')
  @RequirePermission('ai:read')
  @ApiOperation({ summary: 'Detect duplicate/similar tasks' })
  async detectDuplicates(
    @Param('workspaceId') workspaceId: string,
    @Body() body: { taskId: string },
  ) {
    return this.aiService.detectDuplicates(workspaceId, body.taskId);
  }
}
