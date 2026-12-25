import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { OpenAiService } from './openai.service';
import { indexComment, indexTask, type IndexedTask } from './search-index';

const EMBED_BATCH = 50;

/**
 * Keeps document_chunks in step with tasks and comments. The text is written in
 * the same transaction as the change, so keyword search is always current.
 * Embeddings follow in the background when an OpenAI key is configured.
 */
@Injectable()
export class SearchIndex {
  private readonly logger = new Logger(SearchIndex.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly openai: OpenAiService,
  ) {}

  putTask(tx: Tx, task: IndexedTask): Promise<void> {
    return indexTask(tx, task);
  }

  putComment(
    tx: Tx,
    workspaceId: string,
    comment: { id: string; content: string },
    task: { id: string; projectId: string },
  ): Promise<void> {
    return indexComment(tx, workspaceId, comment, task);
  }

  /** Removes the chunks of the matching live tasks and of their comments. */
  async removeTasks(
    tx: Tx,
    workspaceId: string,
    where: Pick<Prisma.TaskWhereInput, 'id' | 'boardId' | 'projectId'>,
  ): Promise<void> {
    const tasks = await tx.task.findMany({
      where: { ...where, workspaceId, deletedAt: null },
      select: { id: true },
    });
    const ids = tasks.map((t) => t.id);
    await tx.$executeRaw`
      DELETE FROM document_chunks
      WHERE workspace_id = ${workspaceId}::uuid AND metadata->>'taskId' = ANY(${ids}::text[])`;
  }

  async removeComments(tx: Tx, workspaceId: string, ids: string[]): Promise<void> {
    await tx.documentChunk.deleteMany({
      where: { workspaceId, entityType: 'comment', entityId: { in: ids } },
    });
  }

  /** Starts embedding whatever has no embedding yet, including leftovers of a failed run. */
  embedPending(workspaceId: string): void {
    if (!this.openai.canEmbed) return;
    this.embedBatch(workspaceId).catch((error: unknown) =>
      this.logger.error(`Embedding failed, will retry with the next change: ${String(error)}`),
    );
  }

  async embedBatch(workspaceId: string): Promise<void> {
    const pending = await this.prisma.withTenant(
      workspaceId,
      (tx) => tx.$queryRaw<{ id: string; content: string }[]>`
        SELECT id, content FROM document_chunks
        WHERE workspace_id = ${workspaceId}::uuid AND embedding IS NULL
        ORDER BY updated_at LIMIT ${EMBED_BATCH}`,
    );
    if (pending.length === 0) return;
    const vectors = await this.openai.embed(pending.map((p) => p.content));
    await this.prisma.withTenant(workspaceId, async (tx) => {
      for (const [i, { id, content }] of pending.entries()) {
        // Skip a chunk whose text changed while the request was running.
        await tx.$executeRaw`
          UPDATE document_chunks SET embedding = ${JSON.stringify(vectors[i])}::vector
          WHERE id = ${id}::uuid AND workspace_id = ${workspaceId}::uuid AND content = ${content}`;
      }
    });
  }
}
