# Notch - System Architecture

## Table of Contents

1. [System Overview](#system-overview)
2. [Multi-Tenant Isolation Layers](#multi-tenant-isolation-layers)
3. [Data Flows](#data-flows)
4. [Threat Model](#threat-model)
5. [Tech Stack Justification](#tech-stack-justification)

---

## System Overview

```
                          +------------------+
                          |    CDN / Edge    |
                          | (Cloudflare/CF)  |
                          +--------+---------+
                                   |
                                   v
                          +------------------+
                          |   Next.js 14     |
                          |   (Frontend)     |
                          |   SSR + SPA      |
                          +--------+---------+
                                   |
                          HTTPS / REST + WS
                                   |
                    +--------------+--------------+
                    |                             |
                    v                             v
          +------------------+          +------------------+
          |   NestJS API     |          |   Socket.IO      |
          |   (REST + Auth)  |          |   (Realtime)     |
          |   Port 3001      |          |   Port 3002      |
          +--+----+----+--+--+          +----+--------+----+
             |    |    |  |                  |        |
             |    |    |  +--------+    +----+        |
             |    |    |           |    |             |
             v    |    v           v    v             v
    +--------+    | +--------+ +----------+   +-----------+
    | Postgres|   | | Redis  | | BullMQ   |   | Redis     |
    | 16      |   | | Cache  | | Workers  |   | Pub/Sub   |
    | + RLS   |   | | 7.x    | | (Jobs)   |   | (Rooms)   |
    | +pgvec  |   | +--------+ +----------+   +-----------+
    +---------+   |
                  v
          +------------------+
          |   Stripe API     |
          |   (Billing)      |
          +------------------+
```

### Component Responsibilities

| Component       | Responsibility                                                    |
| --------------- | ----------------------------------------------------------------- |
| Next.js 14      | SSR landing pages, SPA dashboard, API route proxying              |
| NestJS API      | REST endpoints, auth, RBAC enforcement, business logic            |
| Socket.IO       | Realtime task updates, presence, live cursors, typing indicators  |
| PostgreSQL 16   | Primary data store, RLS tenant isolation, pgvector for embeddings |
| Redis 7         | Session store, cache layer, Socket.IO adapter, BullMQ backend    |
| BullMQ Workers  | Email delivery, webhook processing, AI embedding generation       |
| Stripe          | Subscription billing, usage metering, customer portal             |

---

## Multi-Tenant Isolation Layers

Notch enforces tenant isolation at four distinct layers. A breach at any single layer does not compromise tenant data because the remaining layers continue to enforce boundaries.

```
  Layer 1: Database (PostgreSQL RLS)
  +-------------------------------------------------------------+
  | Every tenant-scoped table has workspace_id column            |
  | RLS policy: workspace_id = current_setting('app.workspace_id') |
  | SET LOCAL app.workspace_id = '<uuid>' per transaction        |
  +-------------------------------------------------------------+
          |
  Layer 2: Application Middleware
  +-------------------------------------------------------------+
  | TenantGuard middleware extracts workspace from session/token |
  | Validates user membership in workspace before proceeding     |
  | Sets Prisma $executeRaw SET LOCAL for every DB call          |
  +-------------------------------------------------------------+
          |
  Layer 3: Cache Namespace
  +-------------------------------------------------------------+
  | Redis keys prefixed: notch:{workspace_id}:{resource}:{id}   |
  | Cache invalidation scoped to workspace namespace             |
  | No cross-workspace cache pollution possible                  |
  +-------------------------------------------------------------+
          |
  Layer 4: Vector Store Namespace
  +-------------------------------------------------------------+
  | pgvector embeddings include workspace_id in WHERE clause     |
  | Similarity search always filters by workspace_id first       |
  | Index: HNSW on (workspace_id, embedding) for partition scan  |
  +-------------------------------------------------------------+
```

### Isolation Verification

Every CI pipeline run executes the `tenant-isolation.test.ts` integration test suite which:

1. Creates two workspaces with separate data
2. Queries as Workspace A and asserts zero rows from Workspace B
3. Attempts cross-tenant mutations and asserts rejection
4. Validates cache keys are namespace-isolated

---

## Data Flows

### Flow 1: Authentication

```
  Browser                Next.js              NestJS API           Postgres         Redis
    |                      |                      |                   |               |
    |-- POST /auth/login ->|                      |                   |               |
    |                      |-- POST /api/auth  -->|                   |               |
    |                      |                      |-- SELECT user --->|               |
    |                      |                      |<-- user row ------|               |
    |                      |                      |-- verify bcrypt   |               |
    |                      |                      |-- create session ----------------->|
    |                      |                      |<-- session_id --------------------|
    |                      |<-- Set-Cookie -------|                   |               |
    |<-- Set-Cookie -------|                      |                   |               |
    |                      |                      |                   |               |
    |-- GET /dashboard --->|                      |                   |               |
    |                      |-- Cookie: sid ------>|                   |               |
    |                      |                      |-- GET session ------------------>|
    |                      |                      |<-- {user, workspace, roles} -----|
    |                      |                      |-- SET LOCAL workspace_id         |
    |                      |<-- workspace data ---|                   |               |
    |<-- rendered page ----|                      |                   |               |
```

**Key decisions:**
- HTTP-only, Secure, SameSite=Lax cookies for session tokens
- CSRF token in X-CSRF-Token header for all mutations
- Sessions stored in Redis with 24h TTL, sliding window renewal
- No JWT -- server-side sessions enable instant revocation

### Flow 2: Task Creation + Realtime Broadcast

```
  Browser              NestJS API          Postgres        BullMQ          Socket.IO      Other Clients
    |                      |                  |              |                |                |
    |-- POST /tasks ------>|                  |              |                |                |
    |                      |-- RBAC check     |              |                |                |
    |                      |-- SET LOCAL wid  |              |                |                |
    |                      |-- INSERT task -->|              |                |                |
    |                      |<-- task row -----|              |                |                |
    |                      |-- audit log ---->|              |                |                |
    |                      |-- enqueue job ------------------>|               |                |
    |                      |-- PUBLISH ---------------------------------------->|               |
    |<-- 201 + task -------|                  |              |                |                |
    |                      |                  |              |                |-- task.created ->|
    |                      |                  |              |                |                |
    |                      |                  |              |-- generate     |                |
    |                      |                  |              |   embedding    |                |
    |                      |                  |<--- UPSERT embedding --------|                |
```

**Key decisions:**
- Synchronous: create task, write audit log, return response
- Asynchronous: embedding generation, notification delivery
- Socket.IO room = `workspace:{workspace_id}:board:{board_id}`
- Only workspace members in the room receive broadcasts

### Flow 3: Billing Entitlement Check

```
  Browser              NestJS API          Redis Cache       Postgres        Stripe
    |                      |                   |                |              |
    |-- POST /tasks ------>|                   |                |              |
    |                      |-- GET entitlement ->|              |              |
    |                      |   key: notch:{wid}:entitlements    |              |
    |                      |<-- cache HIT -----|                |              |
    |                      |-- check task_limit |               |              |
    |                      |   (current < max)  |               |              |
    |                      |-- proceed -------->|               |              |
    |                      |                   |                |              |
    |   --- ON CACHE MISS ---                  |                |              |
    |                      |-- SELECT subscription ------------>|              |
    |                      |<-- subscription row ---------------|              |
    |                      |-- SET entitlements ->|             |              |
    |                      |   TTL: 300s       |                |              |
    |                      |                   |                |              |
    |   --- ON STRIPE WEBHOOK ---              |                |              |
    |                      |<------- subscription.updated ------|--------------|
    |                      |-- verify signature |               |              |
    |                      |-- idempotency check (event_id) -->|              |
    |                      |-- UPDATE subscription ------------>|              |
    |                      |-- INVALIDATE cache ->|             |              |
```

**Key decisions:**
- Entitlements cached in Redis with 5-minute TTL
- Stripe webhooks invalidate cache immediately
- Webhook handlers are idempotent via event_id deduplication table
- Billing state machine: trialing -> active -> past_due -> canceled

### Flow 4: RAG Pipeline (AI Search)

```
  Browser              NestJS API          Postgres (pgvector)      BullMQ (embedding)
    |                      |                      |                        |
    |-- POST /ai/search -->|                      |                        |
    |   { query: "..." }   |                      |                        |
    |                      |-- RBAC check         |                        |
    |                      |-- generate query     |                        |
    |                      |   embedding (OpenAI) |                        |
    |                      |                      |                        |
    |                      |-- Hybrid Search:     |                        |
    |                      |   1. Vector similarity                        |
    |                      |      WHERE workspace_id = :wid                |
    |                      |      ORDER BY embedding <=> :query_vec        |
    |                      |   2. Full-text search                         |
    |                      |      WHERE workspace_id = :wid                |
    |                      |      AND to_tsvector(content) @@ query        |
    |                      |   3. RRF merge scores |                       |
    |                      |<-- ranked results ----|                        |
    |                      |                      |                        |
    |                      |-- Filter by RBAC:    |                        |
    |                      |   Remove results user|                        |
    |                      |   cannot access       |                        |
    |                      |                      |                        |
    |<-- search results ---|                      |                        |
    |                      |                      |                        |
    |   --- BACKGROUND INDEXING ---               |                        |
    |                      |                      |<-- task.created event --|
    |                      |                      |    generate embedding   |
    |                      |                      |    UPSERT into vectors  |
```

**Key decisions:**
- Hybrid search: pgvector cosine similarity + PostgreSQL full-text search
- Reciprocal Rank Fusion (RRF) to merge vector and keyword scores
- All vector queries include `WHERE workspace_id = :wid` (RLS enforced)
- Post-retrieval RBAC filter removes results the user lacks permission to view
- Embeddings generated asynchronously via BullMQ on task/comment creation

---

## Threat Model

### Top 5 Risks and Mitigations

| # | Threat                     | Attack Vector                                                    | Impact   | Mitigation                                                                                                               |
|---|----------------------------|------------------------------------------------------------------|----------|--------------------------------------------------------------------------------------------------------------------------|
| 1 | **RLS Bypass**             | SQL injection or failure to SET LOCAL workspace_id               | Critical | Parameterized queries only (Prisma). Middleware always sets workspace_id. Integration tests verify isolation every CI run. DB user has no BYPASSRLS privilege. |
| 2 | **IDOR (Insecure Direct Object Reference)** | Guessing or enumerating resource UUIDs across workspaces | High     | RLS prevents cross-tenant reads at DB layer. Application-layer ownership checks on all endpoints. UUIDs are v4 (non-sequential). |
| 3 | **XSS (Cross-Site Scripting)** | Stored XSS in task descriptions, comments, or custom fields  | High     | Server-side HTML sanitization with DOMPurify on all user-generated content. CSP headers with strict nonce-based policy. React auto-escapes by default. |
| 4 | **Webhook Replay Attack**  | Replaying captured Stripe webhook payloads                       | Medium   | Stripe signature verification on every webhook. Event ID idempotency table rejects duplicates. Timestamp tolerance window of 300 seconds. |
| 5 | **AI Data Leakage**        | LLM returning context from another tenant or unauthorized boards | Critical | Vector search always includes workspace_id filter. Post-retrieval RBAC filter. Never include raw DB content in LLM system prompts without filtering. Separate embedding namespaces per workspace. |

### Additional Security Controls

- **Rate Limiting**: Per-IP and per-workspace rate limits on all endpoints (express-rate-limit + Redis store)
- **Input Validation**: Zod schemas validate every request body, query param, and path param
- **Audit Trail**: Every mutation writes an immutable audit log entry with actor, action, before/after state
- **Secrets Management**: Environment variables via Doppler/Vault; never committed to repo
- **Dependency Scanning**: Dependabot + Snyk in CI pipeline
- **CORS**: Strict origin allowlist; no wildcard origins

---

## Tech Stack Justification

| Category       | Choice                | Alternatives Considered     | Rationale                                                                                      |
| -------------- | --------------------- | --------------------------- | ---------------------------------------------------------------------------------------------- |
| Frontend       | Next.js 14 (App Router) | Remix, SvelteKit         | SSR for SEO landing pages, RSC for dashboard performance, massive ecosystem, Vercel deployment  |
| API Framework  | NestJS                | Express, Fastify, tRPC      | Decorator-based DI, guards/interceptors for RBAC/audit, module system for team boundaries       |
| Database       | PostgreSQL 16         | CockroachDB, MySQL          | RLS for multi-tenancy, pgvector for AI search, mature ecosystem, excellent Prisma support       |
| ORM            | Prisma                | Drizzle, TypeORM, Kysely    | Type-safe queries, schema-as-code migrations, raw SQL escape hatch for RLS SET LOCAL            |
| Cache/Pub-Sub  | Redis 7               | Memcached, KeyDB            | Unified solution for cache, sessions, Socket.IO adapter, BullMQ backend                        |
| Realtime       | Socket.IO             | WebSocket raw, SSE, Ably    | Room abstraction, Redis adapter for horizontal scaling, automatic reconnection, broad browser support |
| Background Jobs| BullMQ                | Agenda, pg-boss, Temporal   | Redis-backed (already in stack), reliable retry, rate limiting, dashboard UI                    |
| Billing        | Stripe                | Paddle, Chargebee           | Industry standard, comprehensive webhook events, customer portal, usage-based billing support   |
| AI Embeddings  | pgvector + OpenAI     | Pinecone, Weaviate, Qdrant  | Co-located with data (no network hop), RLS applies to vectors, lower operational complexity     |
| Monorepo       | Turborepo + pnpm      | Nx, Lerna                   | Fast incremental builds, simple config, pnpm workspace protocol, remote caching                |
| CI/CD          | GitHub Actions         | CircleCI, GitLab CI        | Native GitHub integration, matrix builds, service containers for integration tests              |
| IaC            | Terraform + Docker    | Pulumi, CDK                 | Declarative, cloud-agnostic, large provider ecosystem, team familiarity                         |
| Observability  | OpenTelemetry + Grafana | Datadog, New Relic        | Vendor-neutral, traces/metrics/logs unified, cost-effective at scale                            |

---

## Deployment Architecture

```
  +------------------------------------------------------------------+
  |                        Kubernetes Cluster                         |
  |                                                                   |
  |  +------------------+  +------------------+  +------------------+ |
  |  | API Deployment   |  | Realtime Deploy  |  | Worker Deploy    | |
  |  | replicas: 3      |  | replicas: 2      |  | replicas: 2      | |
  |  | NestJS           |  | Socket.IO        |  | BullMQ           | |
  |  +--------+---------+  +--------+---------+  +--------+---------+ |
  |           |                      |                      |         |
  |  +--------+----------------------+----------------------+---------+|
  |  |                    Internal Network                            ||
  |  +--------+----------------------+--------------------------------+|
  |           |                      |                                 |
  |  +--------+---------+  +--------+---------+                       |
  |  | PostgreSQL 16    |  | Redis 7          |                       |
  |  | (RDS / CloudNative|  | (ElastiCache /  |                       |
  |  |  PG Operator)    |  |  Redis Operator) |                       |
  |  +------------------+  +------------------+                       |
  +------------------------------------------------------------------+
           |
  +--------+---------+
  | Vercel / CDN     |
  | Next.js Frontend |
  +------------------+
```

### Scaling Strategy

| Component  | Scaling Method              | Trigger Metric                    |
| ---------- | --------------------------- | --------------------------------- |
| API        | Horizontal pod autoscaler   | CPU > 70% or p95 latency > 200ms |
| Realtime   | Horizontal + Redis adapter  | Connection count > 10K per pod    |
| Workers    | Queue-based autoscaler      | Queue depth > 1000 messages       |
| PostgreSQL | Read replicas + connection pooling (PgBouncer) | Query latency > 50ms |
| Redis      | Redis Cluster (6+ nodes)    | Memory > 80% or ops/sec > 100K   |
