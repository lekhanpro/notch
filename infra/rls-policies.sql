-- =============================================================================
-- Notch - Row-Level Security Policies
-- =============================================================================
--
-- This file enables RLS and creates isolation policies for ALL tenant-scoped
-- tables. Every policy filters rows by matching workspace_id against the
-- session-level variable app.workspace_id, set via:
--
--   SET LOCAL app.workspace_id = '<uuid>';
--
-- IMPORTANT:
--   - FORCE ROW LEVEL SECURITY ensures the table owner is also subject to RLS.
--   - The application database user must NOT have SUPERUSER or BYPASSRLS.
--   - SET LOCAL scopes the variable to the current transaction only.
--
-- Run this file after Prisma migrations to apply RLS to all tenant tables.
-- =============================================================================

-- =============================================================================
-- Table: projects
-- =============================================================================

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects FORCE ROW LEVEL SECURITY;

CREATE POLICY projects_select_policy ON projects
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY projects_insert_policy ON projects
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY projects_update_policy ON projects
  FOR UPDATE
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY projects_delete_policy ON projects
  FOR DELETE
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

-- =============================================================================
-- Table: boards
-- =============================================================================

ALTER TABLE boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE boards FORCE ROW LEVEL SECURITY;

CREATE POLICY boards_select_policy ON boards
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY boards_insert_policy ON boards
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY boards_update_policy ON boards
  FOR UPDATE
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY boards_delete_policy ON boards
  FOR DELETE
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

-- =============================================================================
-- Table: columns
-- =============================================================================

ALTER TABLE columns ENABLE ROW LEVEL SECURITY;
ALTER TABLE columns FORCE ROW LEVEL SECURITY;

CREATE POLICY columns_select_policy ON columns
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY columns_insert_policy ON columns
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY columns_update_policy ON columns
  FOR UPDATE
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY columns_delete_policy ON columns
  FOR DELETE
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

-- =============================================================================
-- Table: tasks
-- =============================================================================

ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;

CREATE POLICY tasks_select_policy ON tasks
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY tasks_insert_policy ON tasks
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY tasks_update_policy ON tasks
  FOR UPDATE
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY tasks_delete_policy ON tasks
  FOR DELETE
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

-- =============================================================================
-- Table: subtasks
-- =============================================================================

ALTER TABLE subtasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE subtasks FORCE ROW LEVEL SECURITY;

CREATE POLICY subtasks_select_policy ON subtasks
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY subtasks_insert_policy ON subtasks
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY subtasks_update_policy ON subtasks
  FOR UPDATE
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY subtasks_delete_policy ON subtasks
  FOR DELETE
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

-- =============================================================================
-- Table: comments
-- =============================================================================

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

-- =============================================================================
-- Table: labels
-- =============================================================================

ALTER TABLE labels ENABLE ROW LEVEL SECURITY;
ALTER TABLE labels FORCE ROW LEVEL SECURITY;

CREATE POLICY labels_select_policy ON labels
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY labels_insert_policy ON labels
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY labels_update_policy ON labels
  FOR UPDATE
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY labels_delete_policy ON labels
  FOR DELETE
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

-- =============================================================================
-- Table: task_labels
-- =============================================================================

ALTER TABLE task_labels ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_labels FORCE ROW LEVEL SECURITY;

CREATE POLICY task_labels_select_policy ON task_labels
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY task_labels_insert_policy ON task_labels
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY task_labels_update_policy ON task_labels
  FOR UPDATE
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY task_labels_delete_policy ON task_labels
  FOR DELETE
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

-- =============================================================================
-- Table: notifications
-- =============================================================================

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;

CREATE POLICY notifications_select_policy ON notifications
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY notifications_insert_policy ON notifications
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY notifications_update_policy ON notifications
  FOR UPDATE
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY notifications_delete_policy ON notifications
  FOR DELETE
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

-- =============================================================================
-- Table: subscriptions
-- =============================================================================

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions FORCE ROW LEVEL SECURITY;

CREATE POLICY subscriptions_select_policy ON subscriptions
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY subscriptions_insert_policy ON subscriptions
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY subscriptions_update_policy ON subscriptions
  FOR UPDATE
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

-- No DELETE policy for subscriptions: subscriptions are never hard-deleted.

-- =============================================================================
-- Table: entitlements
-- =============================================================================

ALTER TABLE entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE entitlements FORCE ROW LEVEL SECURITY;

CREATE POLICY entitlements_select_policy ON entitlements
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY entitlements_insert_policy ON entitlements
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY entitlements_update_policy ON entitlements
  FOR UPDATE
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

-- No DELETE policy for entitlements: entitlements are managed by the billing system.

-- =============================================================================
-- Table: audit_logs
-- =============================================================================

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

CREATE POLICY audit_logs_select_policy ON audit_logs
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY audit_logs_insert_policy ON audit_logs
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

-- No UPDATE or DELETE policies for audit_logs: audit logs are IMMUTABLE.
-- Any attempt to UPDATE or DELETE an audit log will be denied by RLS.

-- =============================================================================
-- Table: embeddings
-- =============================================================================

ALTER TABLE embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE embeddings FORCE ROW LEVEL SECURITY;

CREATE POLICY embeddings_select_policy ON embeddings
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY embeddings_insert_policy ON embeddings
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY embeddings_update_policy ON embeddings
  FOR UPDATE
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY embeddings_delete_policy ON embeddings
  FOR DELETE
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

-- =============================================================================
-- Table: workspace_members
-- =============================================================================

ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_members FORCE ROW LEVEL SECURITY;

CREATE POLICY workspace_members_select_policy ON workspace_members
  FOR SELECT
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY workspace_members_insert_policy ON workspace_members
  FOR INSERT
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY workspace_members_update_policy ON workspace_members
  FOR UPDATE
  USING (workspace_id = current_setting('app.workspace_id')::uuid)
  WITH CHECK (workspace_id = current_setting('app.workspace_id')::uuid);

CREATE POLICY workspace_members_delete_policy ON workspace_members
  FOR DELETE
  USING (workspace_id = current_setting('app.workspace_id')::uuid);

-- =============================================================================
-- NOTES
-- =============================================================================
--
-- Tables WITHOUT RLS (global tables, not tenant-scoped):
--   - users           (users can belong to multiple workspaces)
--   - oauth_accounts  (linked to users, not workspaces)
--   - workspaces      (the tenant table itself; accessed via direct queries)
--   - stripe_events   (idempotency log for webhooks; system-level)
--
-- These tables are accessed with direct queries that do not depend on
-- app.workspace_id. Access control for these tables is enforced entirely
-- at the application layer.
--
-- =============================================================================
