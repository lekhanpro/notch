# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project: Notch — Multi-Tenant Task SaaS

---

## 0) Golden Rules
1. **Tenant isolation is non-negotiable**
   - In shared DB mode, every tenant-scoped table MUST have `workspace_id` and RLS policies.
   - In app code, every query MUST be scoped by `workspace_id` derived from session context.
   - Cache/search/vector MUST be namespaced by workspace.

2. **RBAC on every endpoint**
   - Do not rely on the UI to hide actions. Enforce on server.

3. **Audit logging**
   - Mutations that change state must emit audit events (who/what/when/before/after reference).

4. **Stripe billing is a gate**
   - Entitlements must block features at runtime; "plan checks" live in server middleware and shared packages.

5. **AI must be permission-aware**
   - Retrieval must only index and return documents the user can access.
   - Never let prompts include cross-tenant data. Never query vectors without a tenant namespace.

---

## 1) Stack
**Frontend:** Next.js 16 (App Router), TypeScript, Tailwind 4, shadcn-style components, TanStack Query
**Backend API:** NestJS 12, TypeScript, zod schemas from `packages/shared`
**DB:** PostgreSQL + pgvector, Prisma 7
**Realtime:** Socket.IO inside the API, Redis adapter
**Jobs:** none yet; see "Known limits" in `docs/architecture.md`
**Search:** Postgres FTS + pgvector
**Auth:** cookie sessions in Redis, Origin check against CSRF, password, magic link, Google, GitHub
**Observability:** structured logs (pino)

> If the actual repo stack differs, update this section FIRST and then follow it consistently.

---

## 2) Repo Structure
- `/apps/web` — Next.js UI, end-to-end tests in `e2e`
- `/apps/api` — API server; `test` holds the integration tests
- `/packages/shared` — roles, plan limits, validation schemas, API types
- `/infra` — docker-compose for local development
- `/docs` — architecture, API, ADRs, and the GitHub Pages site (`index.html`)

How isolation works, and what a new tenant table needs: `docs/architecture.md`.
Tenant data is only reachable through `PrismaService.withTenant()`.

---

## 3) Core Domain Model
Entities (all tenant-scoped unless noted):
- Workspace (tenant), WorkspaceMember
- Project
- Board, Column/List, Card/Task, Subtask, ChecklistItem
- Comment, Attachment, Reaction (optional)
- Label/Tag
- Notification
- AuditLog (append-only)
- BillingCustomer, Subscription, Entitlement
- AI: DocumentIndex (metadata), EmbeddingChunk

**Rule:** Every tenant-scoped table includes:
- `workspace_id UUID NOT NULL`
- `created_at`, `updated_at`
- `deleted_at` nullable for soft delete (where applicable)

---

## 4) Tenancy Modes
### A) Shared DB Mode (IMPLEMENT NOW)
- Postgres RLS enabled on all tenant tables
- Policies enforce `workspace_id = current_setting('app.workspace_id')::uuid`
- App sets `SET LOCAL app.workspace_id = '<uuid>'` per request transaction.

### B) Dedicated DB Mode (DESIGN + MIGRATION PLAN)
- Each enterprise tenant has its own DB/schema
- Provide migration strategy: export/import, dual-write window (optional), cutover plan and rollback

---

## 5) Auth, Session, and Workspace Context
- Authentication identifies a `user_id`.
- Workspace selection determines `workspace_id` for each request.
- The server MUST derive `workspace_id` from path param or subdomain + membership lookup.
- NEVER trust a raw workspace id from client without membership verification.
- State-changing requests from another Origin are refused (`common/same-origin.middleware.ts`).

---

## 6) RBAC Model
Roles: Owner, Admin, Member, Guest

Permissions are resource/action based, examples:
- `project:create`, `project:read`, `project:update`, `project:delete`
- `board:manage`, `task:assign`, `task:comment`
- `billing:manage`, `audit:read`

Implementation:
- Central permission map in `/packages/shared/rbac`
- Server guard middleware checks `(user_id, workspace_id, permission)`.

---

## 7) Billing & Entitlements (Stripe)
Plans: Free, Pro, Business, Enterprise

Enforcement:
- Entitlements computed server-side and cached (tenant namespace).
- Feature flags: custom roles, audit exports, AI credits, storage limits.

Webhook requirements:
- signature verification, idempotency key storage, safe retries
- state machine for subscription updates

---

## 8) Realtime Collaboration
Must support:
- board live updates (card moved, edited, created)
- presence per board
- typing indicator for comments

Scaling:
- Redis pub/sub to broadcast between API instances
- websocket auth ties to session + workspace

Event contract:
- events must include `workspace_id` and be validated
- clients only subscribe to one workspace namespace at a time

---

## 9) AI / RAG Requirements
### Indexing
Sources: tasks (title, description), comments (content), attachments metadata
Chunking: ~300-800 tokens, store chunk references to original entity and permissions metadata

### Retrieval (permission-aware)
1. determine user access scope (workspace membership + project/board permissions)
2. retrieve candidates using hybrid search (FTS + vector) within tenant namespace
3. filter again by ACL (defense in depth)
4. generate response with citations (links to tasks/comments)

### Logging & Safety
- store AI request metadata (user_id, workspace_id, feature, token usage)
- do not store raw user secrets or private attachments content unless explicitly enabled

---

## 10) Background Jobs
Required: notification fanout, activity feed/audit enrichment, embeddings indexing refresh, retention cleanup (soft-deleted rows), billing entitlement refresh

All jobs must be idempotent where possible, have retry policy + DLQ, and be observable (logs + metrics).

---

## 11) Observability & Security
- structured logs with request_id, user_id, workspace_id
- OTel traces across API, DB, job workers
- rate limiting on auth, AI, webhooks
- secure headers, input validation, output escaping
- encryption in transit always

---

## 12) Delivery Plan (vertical slices)

### Slice 1: Foundations
docker-compose (postgres, redis, mailpit), API + web skeleton, auth + workspace membership, RLS + tenant middleware, basic RBAC, minimal UI shell

### Slice 2: Boards & Tasks MVP
CRUD boards/columns/tasks, drag & drop, realtime board updates, activity feed

### Slice 3: Billing & Entitlements
Stripe checkout + portal, webhook sync, feature gating

### Slice 4: AI (RAG)
indexing pipeline, hybrid retrieval, "Ask workspace" UI

### Slice 5: Enterprise
audit logs UI + export, custom roles, IP allowlist/rate tiers, retention policies

---

## 13) Output Per Slice
For every slice, produce: changeset summary, new/updated files, migrations, tests added, how to run locally, security notes.

---

## 14) Stop Conditions
If you encounter unclear product requirements or contradictory constraints, make a best assumption and record it in an ADR with alternatives. Do not stop progress just to ask questions.
