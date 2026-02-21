import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);

  constructor(private readonly prisma: PrismaService) {}

  async generateEmbedding(text: string): Promise<number[]> {
    // In production, call OpenAI/Anthropic embedding API
    // For now, return a placeholder that matches the expected dimension
    const hash = this.simpleHash(text);
    const embedding = Array.from({ length: 1536 }, (_, i) =>
      Math.sin(hash + i * 0.01) * 0.1,
    );
    return embedding;
  }

  async indexTask(workspaceId: string, taskId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, workspaceId },
      include: { project: true },
    });
    if (!task) return;

    const content = `${task.title}\n${task.description ?? ''}`;
    const embedding = await this.generateEmbedding(content);
    const embeddingStr = `[${embedding.join(',')}]`;

    await this.prisma.$executeRawUnsafe(
      `
      INSERT INTO document_chunks (id, workspace_id, entity_type, entity_id, content, embedding, metadata, created_at, updated_at)
      VALUES (gen_random_uuid(), $1::uuid, 'task', $2, $3, $4::vector, $5::jsonb, NOW(), NOW())
      ON CONFLICT (entity_type, entity_id) DO UPDATE SET
        content = EXCLUDED.content,
        embedding = EXCLUDED.embedding,
        metadata = EXCLUDED.metadata,
        updated_at = NOW()
      `,
      workspaceId,
      taskId,
      content,
      embeddingStr,
      JSON.stringify({ projectId: task.projectId, boardId: task.boardId }),
    );

    this.logger.log(`Indexed task ${taskId} for workspace ${workspaceId}`);
  }

  async indexComment(workspaceId: string, commentId: string) {
    const comment = await this.prisma.comment.findFirst({
      where: { id: commentId, workspaceId },
      include: { task: true },
    });
    if (!comment) return;

    const embedding = await this.generateEmbedding(comment.content);
    const embeddingStr = `[${embedding.join(',')}]`;

    await this.prisma.$executeRawUnsafe(
      `
      INSERT INTO document_chunks (id, workspace_id, entity_type, entity_id, content, embedding, metadata, created_at, updated_at)
      VALUES (gen_random_uuid(), $1::uuid, 'comment', $2, $3, $4::vector, $5::jsonb, NOW(), NOW())
      ON CONFLICT (entity_type, entity_id) DO UPDATE SET
        content = EXCLUDED.content,
        embedding = EXCLUDED.embedding,
        updated_at = NOW()
      `,
      workspaceId,
      commentId,
      comment.content,
      embeddingStr,
      JSON.stringify({ taskId: comment.taskId, projectId: comment.task?.projectId }),
    );
  }

  async removeIndex(entityType: string, entityId: string) {
    await this.prisma.$executeRawUnsafe(
      `DELETE FROM document_chunks WHERE entity_type = $1 AND entity_id = $2`,
      entityType,
      entityId,
    );
  }

  private simpleHash(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash + char) | 0;
    }
    return hash;
  }
}
