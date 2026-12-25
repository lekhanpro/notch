import type { Tx } from '../../common/prisma/prisma.service';

export interface IndexedTask {
  id: string;
  workspaceId: string;
  projectId: string;
  title: string;
  description: string | null;
}

/** Writes the searchable text of a task. A change of text drops the old embedding. */
export async function indexTask(tx: Tx, task: IndexedTask): Promise<void> {
  const content = [task.title, task.description].filter(Boolean).join('\n');
  await putChunk(tx, task.workspaceId, 'task', task.id, content, {
    taskId: task.id,
    projectId: task.projectId,
  });
}

export async function indexComment(
  tx: Tx,
  workspaceId: string,
  comment: { id: string; content: string },
  task: { id: string; projectId: string },
): Promise<void> {
  await putChunk(tx, workspaceId, 'comment', comment.id, comment.content, {
    taskId: task.id,
    projectId: task.projectId,
  });
}

async function putChunk(
  tx: Tx,
  workspaceId: string,
  entityType: 'task' | 'comment',
  entityId: string,
  content: string,
  metadata: { taskId: string; projectId: string },
): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO document_chunks
      (id, workspace_id, entity_type, entity_id, content, metadata, updated_at)
    VALUES (gen_random_uuid(), ${workspaceId}::uuid, ${entityType}, ${entityId}::uuid, ${content},
            ${JSON.stringify(metadata)}::jsonb, now())
    ON CONFLICT (workspace_id, entity_type, entity_id) DO UPDATE SET
      content = EXCLUDED.content,
      metadata = EXCLUDED.metadata,
      embedding = CASE WHEN document_chunks.content = EXCLUDED.content
                       THEN document_chunks.embedding END,
      updated_at = now()`;
}
