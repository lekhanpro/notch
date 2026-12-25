# ADR-004: AI-Powered Search via pgvector with Permission-Aware Retrieval

## Status

Accepted

> **What was built.** This record predates the code, and its samples are design sketches. Hybrid search with rank fusion is implemented. The job queue and per-project filtering are not.
> See [architecture.md](../architecture.md) for the current state.

## Context

Notch aims to provide intelligent search and suggestion features powered by AI:

1. **Semantic search**: Find tasks by meaning, not just keyword match ("blocked deployment tasks" should find "CI pipeline failing on staging")
2. **Smart suggestions**: Suggest related tasks, duplicate detection, auto-categorization
3. **Summarization**: Summarize project status, sprint progress, comment threads

These features require a vector search infrastructure. Key requirements:

- **Tenant isolation**: Embeddings from Workspace A must never appear in Workspace B's search results
- **Permission-aware**: Search results must respect RBAC -- a viewer on Board X should not see results from Board Y if they lack access
- **Low latency**: Search must return results in under 500ms for interactive use
- **Cost efficient**: Minimize external API calls and infrastructure complexity

Three vector storage approaches were evaluated:

| Approach           | Isolation | Ops Complexity | Latency | Cost     |
| ------------------ | --------- | -------------- | ------- | -------- |
| External (Pinecone)| Namespace | High (new infra)| ~100ms | High     |
| Self-hosted (Qdrant)| Collection| Medium         | ~50ms  | Medium   |
| pgvector (in Postgres)| RLS    | Low (existing) | ~80ms  | Low      |

## Decision

We adopt **pgvector** as the vector store, co-located in the existing PostgreSQL database, with **hybrid search** combining vector similarity and full-text search, and **two-stage permission filtering** (RLS + application RBAC).

### Vector Storage Schema

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE embeddings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id),
  resource_type TEXT NOT NULL CHECK (resource_type IN ('task', 'comment', 'document')),
  resource_id UUID NOT NULL,
  content_hash TEXT NOT NULL,           -- SHA-256 of source content, for dedup
  content_preview TEXT NOT NULL,         -- First 500 chars for display
  embedding vector(1536) NOT NULL,       -- OpenAI text-embedding-3-small dimension
  metadata JSONB DEFAULT '{}',           -- { board_id, project_id, labels, etc. }
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),

  UNIQUE (workspace_id, resource_type, resource_id)
);

-- HNSW index for fast approximate nearest neighbor search
-- Partitioned by workspace_id for efficient filtered queries
CREATE INDEX idx_embeddings_vector ON embeddings
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 200);

CREATE INDEX idx_embeddings_workspace ON embeddings (workspace_id);
CREATE INDEX idx_embeddings_resource ON embeddings (resource_type, resource_id);

-- RLS policy: embeddings are tenant-scoped
ALTER TABLE embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE embeddings FORCE ROW LEVEL SECURITY;

CREATE POLICY embeddings_workspace_isolation ON embeddings
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);
```

### Full-Text Search Index

```sql
-- Add tsvector column to tasks for full-text search
ALTER TABLE tasks ADD COLUMN search_vector tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'B')
  ) STORED;

CREATE INDEX idx_tasks_search ON tasks USING gin(search_vector);
```

### Hybrid Search Implementation

```typescript
// ai-search.service.ts
interface SearchResult {
  resourceType: string;
  resourceId: string;
  contentPreview: string;
  score: number;
  metadata: Record<string, unknown>;
}

async hybridSearch(
  workspaceId: string,
  query: string,
  userId: string,
  options: { limit?: number; resourceTypes?: string[] } = {},
): Promise<SearchResult[]> {
  const limit = options.limit ?? 20;
  const k = 60; // RRF constant

  // Step 1: Generate query embedding
  const queryEmbedding = await this.generateEmbedding(query);

  // Step 2: Vector similarity search (RLS enforced via SET LOCAL)
  const vectorResults = await this.prisma.$queryRaw<VectorResult[]>`
    SELECT
      resource_type,
      resource_id,
      content_preview,
      metadata,
      1 - (embedding <=> ${queryEmbedding}::vector) AS similarity
    FROM embeddings
    WHERE workspace_id = ${workspaceId}::uuid
      ${options.resourceTypes ? Prisma.sql`AND resource_type = ANY(${options.resourceTypes})` : Prisma.empty}
    ORDER BY embedding <=> ${queryEmbedding}::vector
    LIMIT ${limit * 2}
  `;

  // Step 3: Full-text keyword search
  const textResults = await this.prisma.$queryRaw<TextResult[]>`
    SELECT
      'task' AS resource_type,
      id AS resource_id,
      substring(title || ' ' || coalesce(description, '') for 500) AS content_preview,
      jsonb_build_object('board_id', board_id, 'project_id', project_id) AS metadata,
      ts_rank(search_vector, websearch_to_tsquery('english', ${query})) AS rank
    FROM tasks
    WHERE workspace_id = ${workspaceId}::uuid
      AND search_vector @@ websearch_to_tsquery('english', ${query})
    ORDER BY rank DESC
    LIMIT ${limit * 2}
  `;

  // Step 4: Reciprocal Rank Fusion (RRF)
  const merged = this.reciprocalRankFusion(vectorResults, textResults, k);

  // Step 5: Permission-aware filtering
  const filtered = await this.filterByPermissions(merged, workspaceId, userId);

  return filtered.slice(0, limit);
}
```

### Reciprocal Rank Fusion

```typescript
private reciprocalRankFusion(
  vectorResults: VectorResult[],
  textResults: TextResult[],
  k: number = 60,
): ScoredResult[] {
  const scoreMap = new Map<string, { result: any; score: number }>();

  // Score vector results
  vectorResults.forEach((result, rank) => {
    const key = `${result.resource_type}:${result.resource_id}`;
    const existing = scoreMap.get(key);
    const rrfScore = 1 / (k + rank + 1);
    scoreMap.set(key, {
      result,
      score: (existing?.score ?? 0) + rrfScore,
    });
  });

  // Score text results
  textResults.forEach((result, rank) => {
    const key = `${result.resource_type}:${result.resource_id}`;
    const existing = scoreMap.get(key);
    const rrfScore = 1 / (k + rank + 1);
    scoreMap.set(key, {
      result: existing?.result ?? result,
      score: (existing?.score ?? 0) + rrfScore,
    });
  });

  // Sort by combined score descending
  return Array.from(scoreMap.values())
    .sort((a, b) => b.score - a.score)
    .map(({ result, score }) => ({
      resourceType: result.resource_type,
      resourceId: result.resource_id,
      contentPreview: result.content_preview,
      metadata: result.metadata,
      score,
    }));
}
```

### Permission-Aware Filtering (Post-Retrieval)

```typescript
private async filterByPermissions(
  results: ScoredResult[],
  workspaceId: string,
  userId: string,
): Promise<ScoredResult[]> {
  if (results.length === 0) return [];

  // Batch-load user's accessible board IDs
  const accessibleBoardIds = await this.rbacService.getAccessibleBoardIds(
    workspaceId,
    userId,
  );

  const accessibleBoardSet = new Set(accessibleBoardIds);

  // Filter results: only include resources the user can access
  return results.filter((result) => {
    const boardId = result.metadata?.board_id as string | undefined;

    // If resource has no board association (workspace-level), allow
    if (!boardId) return true;

    // Check if user has access to this board
    return accessibleBoardSet.has(boardId);
  });
}
```

### Embedding Generation Pipeline

```typescript
// embedding.processor.ts (BullMQ Worker)
@Processor('embeddings')
export class EmbeddingProcessor {
  private readonly openai: OpenAI;

  @Process('generate')
  async generateEmbedding(job: Job<EmbeddingJobData>): Promise<void> {
    const { workspaceId, resourceType, resourceId } = job.data;

    // Load the source content
    const content = await this.loadContent(resourceType, resourceId);
    if (!content) {
      this.logger.warn('Content not found for embedding', { resourceType, resourceId });
      return;
    }

    // Generate content hash for deduplication
    const contentHash = createHash('sha256').update(content).digest('hex');

    // Check if embedding already exists with same content hash
    const existing = await this.prisma.embedding.findUnique({
      where: {
        workspaceId_resourceType_resourceId: {
          workspaceId,
          resourceType,
          resourceId,
        },
      },
    });

    if (existing?.contentHash === contentHash) {
      this.logger.debug('Embedding already up to date', { resourceType, resourceId });
      return;
    }

    // Generate embedding via OpenAI
    const response = await this.openai.embeddings.create({
      model: 'text-embedding-3-small',
      input: content.substring(0, 8000), // Token limit safety
    });

    const embedding = response.data[0].embedding;

    // Upsert embedding record
    await this.prisma.embedding.upsert({
      where: {
        workspaceId_resourceType_resourceId: {
          workspaceId,
          resourceType,
          resourceId,
        },
      },
      create: {
        workspaceId,
        resourceType,
        resourceId,
        contentHash,
        contentPreview: content.substring(0, 500),
        embedding,
        metadata: await this.buildMetadata(resourceType, resourceId),
      },
      update: {
        contentHash,
        contentPreview: content.substring(0, 500),
        embedding,
        metadata: await this.buildMetadata(resourceType, resourceId),
        updatedAt: new Date(),
      },
    });
  }

  private async loadContent(resourceType: string, resourceId: string): Promise<string | null> {
    switch (resourceType) {
      case 'task': {
        const task = await this.prisma.task.findUnique({
          where: { id: resourceId },
          include: { labels: true },
        });
        if (!task) return null;
        return [
          task.title,
          task.description ?? '',
          task.labels.map(l => l.name).join(', '),
        ].join('\n');
      }
      case 'comment': {
        const comment = await this.prisma.comment.findUnique({
          where: { id: resourceId },
        });
        return comment?.content ?? null;
      }
      default:
        return null;
    }
  }

  private async buildMetadata(
    resourceType: string,
    resourceId: string,
  ): Promise<Record<string, unknown>> {
    if (resourceType === 'task') {
      const task = await this.prisma.task.findUnique({
        where: { id: resourceId },
        select: { boardId: true, projectId: true, columnId: true },
      });
      return {
        board_id: task?.boardId,
        project_id: task?.projectId,
        column_id: task?.columnId,
      };
    }
    if (resourceType === 'comment') {
      const comment = await this.prisma.comment.findUnique({
        where: { id: resourceId },
        include: { task: { select: { boardId: true, projectId: true } } },
      });
      return {
        board_id: comment?.task?.boardId,
        project_id: comment?.task?.projectId,
      };
    }
    return {};
  }
}
```

### Event-Driven Embedding Updates

```typescript
// Triggered when a task is created or updated
@OnEvent('task.created')
@OnEvent('task.updated')
async handleTaskChange(event: TaskChangeEvent): Promise<void> {
  await this.embeddingQueue.add('generate', {
    workspaceId: event.workspaceId,
    resourceType: 'task',
    resourceId: event.taskId,
  }, {
    delay: 2000,      // Debounce rapid edits
    removeOnComplete: true,
    removeOnFail: 100, // Keep last 100 failures for debugging
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
  });
}
```

## Consequences

### Positive

- **Unified data layer**: Embeddings live in PostgreSQL alongside source data. No external vector database to manage, monitor, or pay for.
- **RLS enforcement**: The same RLS policies that protect tasks and comments also protect their embeddings. Tenant isolation is automatic.
- **Hybrid search quality**: Combining vector similarity with keyword search via RRF produces better results than either approach alone, especially for queries that mix semantic intent with specific terms.
- **Low operational overhead**: pgvector is a PostgreSQL extension, managed by the same DBA processes as the rest of the database.
- **Cost efficient**: OpenAI embedding generation is cheap ($0.02 per 1M tokens for text-embedding-3-small). No recurring vector database hosting costs.

### Negative

- **pgvector scale ceiling**: pgvector performs well up to ~5M vectors per table with HNSW indexing. Beyond that, query latency increases. Mitigation: partition by workspace_id if needed, or migrate hot tenants to dedicated Qdrant instances.
- **OpenAI dependency**: Embedding generation requires OpenAI API calls. Latency and availability depend on a third-party service. Mitigation: Batch processing via BullMQ with retry logic; consider local embedding models (e.g., all-MiniLM-L6-v2) as fallback.
- **Stale embeddings**: If a task is edited, the embedding is regenerated asynchronously. There is a brief window where search results reflect old content. The 2-second debounce + queue processing typically resolves this within 5-10 seconds.

### Risks

- **Risk: AI data leakage across tenants.** Mitigation: RLS on the embeddings table enforces workspace_id filtering at the database level. Post-retrieval RBAC filtering removes results the user cannot access. Both layers must fail for leakage to occur.
- **Risk: pgvector index rebuild during high traffic.** Mitigation: HNSW indexes are built incrementally (no full rebuild on INSERT). REINDEX operations are scheduled during maintenance windows.
- **Risk: OpenAI API cost spike from mass re-indexing.** Mitigation: Content hash deduplication avoids regenerating unchanged embeddings. Rate limiting on the BullMQ queue caps API calls per minute.

## Implementation Notes

### Rollout Steps

1. Enable pgvector extension in PostgreSQL
2. Create embeddings table with RLS policies
3. Implement BullMQ embedding generation worker
4. Backfill embeddings for existing tasks (batch job with rate limiting)
5. Implement hybrid search endpoint with RRF
6. Add permission-aware post-retrieval filtering
7. Integrate search UI in frontend

### Performance Targets

| Operation                | Target Latency | Notes                              |
| ------------------------ | -------------- | ---------------------------------- |
| Embedding generation     | < 200ms        | OpenAI API call                    |
| Vector similarity search | < 100ms        | With HNSW index, workspace filter  |
| Full-text search         | < 50ms         | GIN index on tsvector              |
| Hybrid search (end-to-end)| < 500ms       | Including RRF merge and RBAC filter|
