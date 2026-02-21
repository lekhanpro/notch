# Notch Database Schema

## Overview

PostgreSQL 16 with the following extensions:
- `uuid-ossp` -- UUID generation
- `pgcrypto` -- Cryptographic functions
- `vector` -- pgvector for AI embeddings (1536 dimensions)

All tenant-scoped tables include a `workspace_id` column with Row-Level Security (RLS) enabled.

All tables use `UUID` primary keys generated with `gen_random_uuid()`.

All tables include `created_at` and `updated_at` timestamp columns.

Soft deletes use a nullable `deleted_at` column where applicable.

---

## Tables

### users

Global table (not tenant-scoped). Users can belong to multiple workspaces.

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT,                                -- NULL for OAuth-only users
  avatar_url TEXT,
  email_verified BOOLEAN DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX idx_users_email ON users (email) WHERE deleted_at IS NULL;
```

### oauth_accounts

Global table. Links OAuth providers to user accounts.

```sql
CREATE TABLE oauth_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'github')),
  provider_account_id TEXT NOT NULL,
  access_token TEXT,
  refresh_token TEXT,
  token_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (provider, provider_account_id)
);

CREATE INDEX idx_oauth_accounts_user ON oauth_accounts (user_id);
```

### workspaces

Global table. Represents a tenant.

```sql
CREATE TABLE workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  owner_id UUID NOT NULL REFERENCES users(id),
  logo_url TEXT,
  settings JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX idx_workspaces_slug ON workspaces (slug) WHERE deleted_at IS NULL;
```

### workspace_members

Junction table. Maps users to workspaces with roles.

```sql
CREATE TABLE workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member'
    CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
  invited_by UUID REFERENCES users(id),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,

  UNIQUE (workspace_id, user_id)
);

CREATE INDEX idx_workspace_members_workspace ON workspace_members (workspace_id);
CREATE INDEX idx_workspace_members_user ON workspace_members (user_id);
```

### projects

Tenant-scoped. Organizational container for boards.

```sql
CREATE TABLE projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT DEFAULT '#6366F1',
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_projects_workspace ON projects (workspace_id, created_at DESC);
```

### boards

Tenant-scoped. Kanban boards within a project.

```sql
CREATE TABLE boards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  is_public BOOLEAN DEFAULT TRUE,      -- Visible to all workspace members
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_boards_workspace_project ON boards (workspace_id, project_id);
```

### columns

Tenant-scoped. Columns within a board (To Do, In Progress, Done, etc.).

```sql
CREATE TABLE columns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  board_id UUID NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  wip_limit INTEGER,                   -- Work In Progress limit (NULL = unlimited)
  color TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_columns_board ON columns (workspace_id, board_id, position);
```

### tasks

Tenant-scoped. Individual task cards.

```sql
CREATE TABLE tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  board_id UUID NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  column_id UUID NOT NULL REFERENCES columns(id),
  project_id UUID NOT NULL REFERENCES projects(id),
  title TEXT NOT NULL,
  description TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  priority TEXT DEFAULT 'medium'
    CHECK (priority IN ('urgent', 'high', 'medium', 'low', 'none')),
  status TEXT DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'review', 'done', 'archived')),
  assignee_id UUID REFERENCES users(id),
  reporter_id UUID NOT NULL REFERENCES users(id),
  due_date TIMESTAMPTZ,
  estimated_hours NUMERIC(6,2),
  cover_image_url TEXT,
  metadata JSONB DEFAULT '{}',
  search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'B')
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_tasks_workspace_board ON tasks (workspace_id, board_id, column_id, position);
CREATE INDEX idx_tasks_workspace_assignee ON tasks (workspace_id, assignee_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_tasks_workspace_status ON tasks (workspace_id, status, created_at DESC);
CREATE INDEX idx_tasks_workspace_due ON tasks (workspace_id, due_date) WHERE due_date IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_tasks_search ON tasks USING gin(search_vector);
```

### subtasks

Tenant-scoped. Checklist items within a task.

```sql
CREATE TABLE subtasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  completed BOOLEAN DEFAULT FALSE,
  position INTEGER NOT NULL DEFAULT 0,
  completed_by UUID REFERENCES users(id),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_subtasks_task ON subtasks (workspace_id, task_id, position);
```

### comments

Tenant-scoped. Comments on tasks.

```sql
CREATE TABLE comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES users(id),
  content TEXT NOT NULL,
  mentions UUID[] DEFAULT '{}',        -- Array of mentioned user IDs
  edited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_comments_task ON comments (workspace_id, task_id, created_at DESC);
```

### labels

Tenant-scoped. Workspace-level labels for categorizing tasks.

```sql
CREATE TABLE labels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#6366F1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (workspace_id, name)
);

CREATE INDEX idx_labels_workspace ON labels (workspace_id);
```

### task_labels

Junction table. Many-to-many between tasks and labels.

```sql
CREATE TABLE task_labels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  label_id UUID NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (task_id, label_id)
);

CREATE INDEX idx_task_labels_task ON task_labels (workspace_id, task_id);
CREATE INDEX idx_task_labels_label ON task_labels (workspace_id, label_id);
```

### notifications

Tenant-scoped. In-app notifications.

```sql
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK (type IN (
    'task_assigned', 'task_mentioned', 'comment_added',
    'task_due_soon', 'task_overdue', 'member_invited',
    'board_shared', 'sprint_completed'
  )),
  title TEXT NOT NULL,
  body TEXT,
  resource_type TEXT,
  resource_id UUID,
  actor_id UUID REFERENCES users(id),
  read BOOLEAN DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user ON notifications (workspace_id, user_id, read, created_at DESC);
```

### subscriptions

Tenant-scoped. Billing subscription for each workspace.

```sql
CREATE TABLE subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) UNIQUE,
  stripe_customer_id TEXT NOT NULL UNIQUE,
  stripe_subscription_id TEXT UNIQUE,
  plan TEXT NOT NULL DEFAULT 'free'
    CHECK (plan IN ('free', 'pro', 'business', 'enterprise')),
  status TEXT NOT NULL DEFAULT 'trialing'
    CHECK (status IN ('trialing', 'active', 'past_due', 'canceled', 'paused')),
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN DEFAULT FALSE,
  trial_end TIMESTAMPTZ,
  seat_count INTEGER NOT NULL DEFAULT 1,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_subscriptions_workspace ON subscriptions (workspace_id);
CREATE INDEX idx_subscriptions_stripe_customer ON subscriptions (stripe_customer_id);
```

### entitlements

Tenant-scoped. Cached plan limits for fast enforcement.

```sql
CREATE TABLE entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) UNIQUE,
  plan TEXT NOT NULL,
  task_limit INTEGER NOT NULL,
  member_limit INTEGER NOT NULL,
  ai_query_limit INTEGER NOT NULL,
  storage_limit_bytes BIGINT NOT NULL,
  features JSONB NOT NULL DEFAULT '{}',
  cached_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### stripe_events

Global table (not tenant-scoped). Idempotency log for Stripe webhooks.

```sql
CREATE TABLE stripe_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  payload JSONB NOT NULL
);

CREATE INDEX idx_stripe_events_type ON stripe_events (event_type, processed_at DESC);
```

### audit_logs

Tenant-scoped. Immutable audit trail.

```sql
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id),
  actor_id TEXT NOT NULL,              -- User UUID or 'system:stripe-webhook'
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id UUID,
  before_state JSONB,
  after_state JSONB,
  ip_address INET,
  request_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_workspace ON audit_logs (workspace_id, created_at DESC);
CREATE INDEX idx_audit_logs_actor ON audit_logs (workspace_id, actor_id, created_at DESC);
CREATE INDEX idx_audit_logs_resource ON audit_logs (workspace_id, resource_type, resource_id);
```

### embeddings

Tenant-scoped. Vector embeddings for AI search.

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE embeddings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('task', 'comment', 'document')),
  resource_id UUID NOT NULL,
  content_hash TEXT NOT NULL,
  content_preview TEXT NOT NULL,
  embedding vector(1536) NOT NULL,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (workspace_id, resource_type, resource_id)
);

CREATE INDEX idx_embeddings_vector ON embeddings
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 200);

CREATE INDEX idx_embeddings_workspace ON embeddings (workspace_id);
CREATE INDEX idx_embeddings_resource ON embeddings (resource_type, resource_id);
```

---

## RLS Policy Examples

### Example 1: tasks table

```sql
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;

-- SELECT: Users can only see tasks in their workspace
CREATE POLICY tasks_select_policy ON tasks
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

-- INSERT: Users can only create tasks in their workspace
CREATE POLICY tasks_insert_policy ON tasks
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

-- UPDATE: Users can only update tasks in their workspace
CREATE POLICY tasks_update_policy ON tasks
  FOR UPDATE
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

-- DELETE: Users can only delete tasks in their workspace
CREATE POLICY tasks_delete_policy ON tasks
  FOR DELETE
  USING (workspace_id = current_setting('app.workspace_id')::uuid);
```

### Example 2: comments table

```sql
ALTER TABLE comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE comments FORCE ROW LEVEL SECURITY;

CREATE POLICY comments_select_policy ON comments
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY comments_insert_policy ON comments
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY comments_update_policy ON comments
  FOR UPDATE
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY comments_delete_policy ON comments
  FOR DELETE
  USING (workspace_id = current_setting('app.workspace_id')::uuid);
```

### Example 3: audit_logs table

```sql
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

-- SELECT: Workspace-scoped reads only
CREATE POLICY audit_logs_select_policy ON audit_logs
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

-- INSERT: Workspace-scoped inserts (application writes audit logs within tenant context)
CREATE POLICY audit_logs_insert_policy ON audit_logs
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

-- No UPDATE or DELETE policies: Audit logs are immutable.
-- Attempting to UPDATE or DELETE will be denied by RLS.
```

---

## Entity Relationship Diagram (Text)

```
users ──────┐
            │ 1:N
            ├──── oauth_accounts
            │
            │ N:M (via workspace_members)
            ├──── workspaces ────┐
            │                    │ 1:1
            │                    ├──── subscriptions
            │                    ├──── entitlements
            │                    │
            │                    │ 1:N
            │                    ├──── projects ─────┐
            │                    │                   │ 1:N
            │                    │                   ├──── boards ────────┐
            │                    │                   │                   │ 1:N
            │                    │                   │                   ├──── columns
            │                    │                   │                   │
            │                    │                   │                   │ 1:N
            │                    │                   │                   ├──── tasks ──────┐
            │                    │                   │                   │                │ 1:N
            │                    │                   │                   │                ├── subtasks
            │                    │                   │                   │                ├── comments
            │                    │                   │                   │                ├── task_labels
            │                    │                   │                   │
            │                    │                   │                   │
            │                    ├──── labels ───────┘ (via task_labels)
            │                    ├──── notifications
            │                    ├──── audit_logs
            │                    ├──── embeddings
            │
            │
stripe_events (global, not tenant-scoped)
```
