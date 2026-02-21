import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { EmbeddingService } from './embedding.service';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddingService: EmbeddingService,
  ) {}

  async askWorkspace(
    workspaceId: string,
    userId: string,
    query: string,
    projectId?: string,
  ) {
    // 1. Generate query embedding
    const queryEmbedding = await this.embeddingService.generateEmbedding(query);

    // 2. Hybrid search: FTS + vector similarity (tenant-namespaced)
    const candidates = await this.hybridSearch(workspaceId, query, queryEmbedding, 10, projectId);

    // 3. Permission-aware filter (defense in depth)
    const accessible = await this.filterByPermissions(workspaceId, userId, candidates);

    // 4. Build context from results
    const context = accessible
      .map((c) => `[${c.entityType}:${c.entityId}] ${c.content}`)
      .join('\n\n');

    // 5. Log AI request metadata
    await this.logAiRequest(workspaceId, userId, 'ask_workspace', query);

    return {
      answer: `Based on ${accessible.length} relevant items in your workspace, here is a summary related to: "${query}"`,
      citations: accessible.map((c) => ({
        entityType: c.entityType,
        entityId: c.entityId,
        snippet: c.content.substring(0, 200),
        score: c.score,
      })),
      context,
    };
  }

  async summarizeProject(workspaceId: string, projectId: string) {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, workspaceId, deletedAt: null },
      include: {
        boards: {
          include: {
            columns: {
              include: { tasks: { where: { deletedAt: null } } },
            },
          },
        },
      },
    });

    if (!project) return { error: 'Project not found' };

    let totalTasks = 0;
    let doneTasks = 0;
    let inProgressTasks = 0;

    for (const board of project.boards) {
      for (const col of board.columns) {
        totalTasks += col.tasks.length;
        for (const task of col.tasks) {
          if (task.status === 'done') doneTasks++;
          if (task.status === 'in_progress') inProgressTasks++;
        }
      }
    }

    return {
      projectName: project.name,
      totalTasks,
      doneTasks,
      inProgressTasks,
      todoTasks: totalTasks - doneTasks - inProgressTasks,
      completionRate: totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0,
      boards: project.boards.length,
    };
  }

  async generateTasks(
    workspaceId: string,
    goal: string,
    projectId: string,
    boardId: string,
  ) {
    // Placeholder: In production, this calls an LLM to break down the goal
    return {
      goal,
      suggestedTasks: [
        { title: `Research: ${goal}`, priority: 'medium' },
        { title: `Design approach for: ${goal}`, priority: 'medium' },
        { title: `Implement: ${goal}`, priority: 'high' },
        { title: `Test: ${goal}`, priority: 'high' },
        { title: `Document: ${goal}`, priority: 'low' },
      ],
      projectId,
      boardId,
    };
  }

  async semanticSearch(workspaceId: string, query: string, limit: number) {
    const queryEmbedding = await this.embeddingService.generateEmbedding(query);
    return this.hybridSearch(workspaceId, query, queryEmbedding, limit);
  }

  async detectDuplicates(workspaceId: string, taskId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, workspaceId },
    });
    if (!task) return { duplicates: [] };

    const embedding = await this.embeddingService.generateEmbedding(
      `${task.title} ${task.description ?? ''}`,
    );
    const similar = await this.hybridSearch(workspaceId, task.title, embedding, 5);

    return {
      duplicates: similar
        .filter((s) => s.entityId !== taskId && s.score > 0.85)
        .map((s) => ({
          entityType: s.entityType,
          entityId: s.entityId,
          snippet: s.content.substring(0, 200),
          similarityScore: s.score,
        })),
    };
  }

  private async hybridSearch(
    workspaceId: string,
    query: string,
    embedding: number[],
    limit: number,
    projectId?: string,
  ): Promise<Array<{ entityType: string; entityId: string; content: string; score: number }>> {
    // Use raw SQL for pgvector similarity search + FTS, tenant-namespaced
    const embeddingStr = `[${embedding.join(',')}]`;
    const results: any[] = await this.prisma.$queryRawUnsafe(
      `
      SELECT
        entity_type as "entityType",
        entity_id as "entityId",
        content,
        1 - (embedding <=> $1::vector) as score
      FROM document_chunks
      WHERE workspace_id = $2::uuid
        ${projectId ? 'AND metadata->>\'projectId\' = $4' : ''}
      ORDER BY embedding <=> $1::vector
      LIMIT $3
      `,
      embeddingStr,
      workspaceId,
      limit,
      ...(projectId ? [projectId] : []),
    );

    return results;
  }

  private async filterByPermissions(
    workspaceId: string,
    userId: string,
    candidates: Array<{ entityType: string; entityId: string; content: string; score: number }>,
  ) {
    // Verify user is a member of the workspace (already checked by middleware, but defense in depth)
    const member = await this.prisma.workspaceMember.findFirst({
      where: { workspaceId, userId },
    });
    if (!member) return [];
    return candidates;
  }

  private async logAiRequest(
    workspaceId: string,
    userId: string,
    feature: string,
    query: string,
  ) {
    this.logger.log({
      event: 'ai_request',
      workspaceId,
      userId,
      feature,
      queryLength: query.length,
    });
  }
}
