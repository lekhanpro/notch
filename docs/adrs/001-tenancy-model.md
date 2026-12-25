# ADR-001: Multi-Tenant Isolation via PostgreSQL Row-Level Security

## Status

Accepted

> **What was built.** This record predates the code, and its samples are design sketches. The shared-database model is implemented as migrations, with a separate database role for the API. The dedicated-database option is not.
> See [architecture.md](../architecture.md) for the current state.

## Context

Notch is a multi-tenant SaaS platform where hundreds to thousands of workspaces (tenants) coexist on the same infrastructure. Each workspace contains sensitive project data, task details, comments, and file attachments that must be invisible to other workspaces.

We need a tenancy model that satisfies the following requirements:

1. **Hard isolation**: No query, bug, or misconfiguration should allow Workspace A to read Workspace B's data
2. **Operational simplicity**: Migrations, backups, and schema changes apply uniformly across all tenants
3. **Cost efficiency**: Per-tenant infrastructure (separate databases or schemas) does not scale economically below 10K tenants
4. **Performance**: Queries must perform well with thousands of tenants sharing the same tables
5. **Compliance**: Enterprise customers may require dedicated database instances for regulatory reasons

Three tenancy models were evaluated:

| Model              | Isolation | Ops Complexity | Cost per Tenant | Migration Effort |
| ------------------ | --------- | -------------- | --------------- | ---------------- |
| Database-per-tenant | Strongest | Very High      | High            | Per-database     |
| Schema-per-tenant  | Strong    | High           | Medium          | Per-schema       |
| Shared schema + RLS | Strong   | Low            | Low             | Single migration |

## Decision

We adopt **shared database, shared schema with PostgreSQL Row-Level Security (RLS)** as the primary tenancy model for all environments.

### Core Design

Every tenant-scoped table includes a `workspace_id UUID NOT NULL` column. RLS policies on every such table enforce that queries only return rows matching the current transaction's workspace context.

**Setting the tenant context per transaction:**

```sql
-- Called at the start of every API request after authentication
SET LOCAL app.workspace_id = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
```

`SET LOCAL` scopes the setting to the current transaction. When the transaction ends (commit or rollback), the setting is automatically cleared. This prevents context leakage between requests.

**Example RLS policy (tasks table):**

```sql
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;

CREATE POLICY tasks_workspace_isolation ON tasks
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);
```

`FORCE ROW LEVEL SECURITY` ensures that even table owners (the application database user) are subject to RLS. Without this, the application user could bypass policies.

**Application middleware (NestJS):**

```typescript
// tenant.middleware.ts
@Injectable()
export class TenantMiddleware implements NestMiddleware {
  constructor(private readonly prisma: PrismaService) {}

  async use(req: Request, _res: Response, next: NextFunction) {
    const workspaceId = req.session?.workspaceId;

    if (!workspaceId) {
      throw new ForbiddenException('No workspace context');
    }

    // Validate user is a member of this workspace
    const membership = await this.prisma.$queryRaw`
      SELECT 1 FROM workspace_members
      WHERE workspace_id = ${workspaceId}::uuid
        AND user_id = ${req.session.userId}::uuid
        AND deleted_at IS NULL
      LIMIT 1
    `;

    if (!membership?.length) {
      throw new ForbiddenException('Not a member of this workspace');
    }

    // Store for use in service layer
    req.tenantId = workspaceId;
    next();
  }
}
```

**Prisma extension for automatic tenant context:**

```typescript
// prisma-tenant.extension.ts
export function withTenantContext(prisma: PrismaClient, workspaceId: string) {
  return prisma.$extends({
    query: {
      $allOperations({ args, query }) {
        return prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceId}, true)`;
          return query(args);
        });
      },
    },
  });
}
```

### Enterprise Dedicated Database Option

For enterprise customers requiring dedicated infrastructure (SOC 2 Type II, HIPAA, or contractual requirements), we support provisioning a dedicated PostgreSQL instance. The application routes requests based on a workspace-to-connection mapping table:

```typescript
// connection-router.ts
const connectionMap: Map<string, PrismaClient> = new Map();

function getClientForWorkspace(workspaceId: string): PrismaClient {
  // Check if workspace has dedicated DB
  const override = dedicatedDbConfig.get(workspaceId);
  if (override) {
    return getOrCreateClient(override.connectionString);
  }
  // Default shared database
  return sharedPrismaClient;
}
```

The dedicated database uses the same schema and migrations as the shared database. RLS remains enabled even on dedicated instances as a defense-in-depth measure.

### Indexing Strategy

Every tenant-scoped table has a composite index starting with `workspace_id`:

```sql
CREATE INDEX idx_tasks_workspace_status ON tasks (workspace_id, status, created_at DESC);
CREATE INDEX idx_tasks_workspace_board ON tasks (workspace_id, board_id, column_id, position);
CREATE INDEX idx_comments_workspace_task ON comments (workspace_id, task_id, created_at DESC);
```

This ensures the query planner can efficiently filter by workspace before scanning other columns. Without these indexes, RLS policies would cause full table scans.

## Consequences

### Positive

- **Single migration path**: Schema changes apply once to the shared database. No per-tenant migration orchestration required.
- **Cost efficient**: All tenants share compute, memory, and connection pools. Per-tenant cost approaches zero for small workspaces.
- **Defense in depth**: RLS at the database layer means even application bugs (missing WHERE clauses, ORM misuse) cannot leak data across tenants.
- **Operational simplicity**: One database to monitor, backup, and tune. Standard PostgreSQL tooling applies.
- **Familiar technology**: PostgreSQL RLS is a mature, well-documented feature. No custom multi-tenancy framework to maintain.

### Negative

- **Noisy neighbor risk**: A workspace running expensive queries can affect performance for all tenants on the shared database. Mitigated with statement timeouts, connection pooling, and read replicas.
- **RLS performance overhead**: RLS adds a predicate to every query. With proper indexing on `workspace_id`, the overhead is negligible (< 1ms per query in benchmarks), but it is nonzero.
- **Schema coupling**: All tenants share the same schema version. Custom fields or per-tenant schema extensions require a generic mechanism (JSONB columns or an EAV pattern).
- **Complexity of SET LOCAL**: Every database call must be wrapped in a transaction that sets the tenant context. Forgetting this is a security vulnerability. Mitigated by the Prisma extension and integration tests.

### Risks

- **Risk: Bypassing RLS via direct SQL or superuser connections.** Mitigation: The application database user never has SUPERUSER or BYPASSRLS privileges. The Prisma extension enforces SET LOCAL. CI tests verify isolation on every run.
- **Risk: Connection pool exhaustion from too many tenants.** Mitigation: PgBouncer in transaction pooling mode. Connection limits per workspace via application-layer rate limiting.
- **Risk: Forgetting to add workspace_id or RLS to a new table.** Mitigation: A CI check scans all migration files and verifies that every new table with tenant data has RLS enabled and a workspace_id column.

## Implementation Notes

### Migration Rollout

1. All existing tables already have `workspace_id` as part of the initial schema (greenfield project).
2. RLS policies are applied via a dedicated migration file (`infra/rls-policies.sql`).
3. The `FORCE ROW LEVEL SECURITY` flag is critical -- without it, the table owner bypasses policies.

### Testing Strategy

1. **Unit tests**: Mock Prisma client, verify SET LOCAL is called with correct workspace_id.
2. **Integration tests**: Create two workspaces, insert data in both, query as each workspace, assert zero cross-contamination.
3. **CI gate**: The `tenant-isolation.test.ts` suite runs on every PR that modifies any migration or model file.

### Monitoring

- Log slow queries with workspace_id context for per-tenant performance analysis.
- Alert on queries that do not include workspace_id in the WHERE clause (pg_stat_statements analysis).
- Dashboard showing per-workspace query volume and latency percentiles.

## Alternatives Rejected

### Schema-per-Tenant

Each tenant gets a PostgreSQL schema (e.g., `tenant_abc123.tasks`). This provides strong isolation but requires per-schema migrations, complicates connection pooling, and adds operational burden that grows linearly with tenant count. Rejected for cost and complexity at our expected scale (1K-100K tenants).

### Database-per-Tenant

Each tenant gets a separate PostgreSQL instance. Maximum isolation but extremely expensive and operationally complex. A single schema migration must be applied to hundreds of databases. Rejected as the default model, but supported as an enterprise add-on (see above).

### Application-Layer Filtering Only

Adding `WHERE workspace_id = :id` to every query without RLS. This is fragile -- a single missing WHERE clause leaks data. RLS provides a safety net that application-layer filtering alone cannot guarantee. Rejected as the primary mechanism; used as a secondary layer.
