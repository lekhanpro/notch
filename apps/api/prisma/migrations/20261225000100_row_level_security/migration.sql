-- Row level security.
--
-- Migrations run as the schema owner. The API connects as notch_app, which owns
-- nothing, is not a superuser and has no BYPASSRLS, so these policies always
-- apply to it. The API sets one of these per transaction (see PrismaService):
--
--   app.workspace_id        the tenant the transaction works in
--   app.user_id             the signed-in user, to find their own memberships
--   app.stripe_customer_id  the customer of a verified Stripe event
--
-- An unset value reads as NULL, which matches no row.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'notch_app') THEN
    -- No password here: enable login yourself with ALTER ROLE notch_app LOGIN PASSWORD '...'
    CREATE ROLE notch_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

CREATE FUNCTION app_workspace_id() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.workspace_id', true), '')::uuid $$;

CREATE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;

-- Only a verified address may claim an invite.
CREATE FUNCTION app_verified_email() RETURNS text LANGUAGE sql STABLE
  AS $$ SELECT email FROM users WHERE id = app_user_id() AND email_verified $$;

-- ── Grants ──

GRANT USAGE ON SCHEMA public TO notch_app;
GRANT SELECT, INSERT, UPDATE ON users, magic_link_tokens, workspaces TO notch_app;
GRANT SELECT, INSERT ON oauth_accounts, processed_webhook_events, audit_logs TO notch_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  workspace_members, workspace_invites, projects, project_members, boards, columns, tasks,
  subtasks, checklist_items, labels, task_labels, comments, notifications,
  notification_preferences, billing_customers, document_chunks
TO notch_app;

-- ── Tenant tables: one workspace per transaction ──

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'workspace_members', 'workspace_invites', 'projects', 'project_members', 'boards', 'columns',
    'tasks', 'subtasks', 'checklist_items', 'labels', 'task_labels', 'comments', 'notifications',
    'notification_preferences', 'billing_customers', 'document_chunks'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id())', t);
  END LOOP;
END
$$;

-- ── Audit log: append only ──

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_select ON audit_logs FOR SELECT USING (workspace_id = app_workspace_id());
CREATE POLICY tenant_insert ON audit_logs FOR INSERT WITH CHECK (workspace_id = app_workspace_id());

-- ── Reads that happen before a workspace is known ──

CREATE POLICY own_memberships ON workspace_members FOR SELECT USING (user_id = app_user_id());

CREATE POLICY own_invites ON workspace_invites FOR SELECT USING (email = app_verified_email());

CREATE POLICY own_stripe_customer ON billing_customers FOR SELECT
  USING (stripe_customer_id = NULLIF(current_setting('app.stripe_customer_id', true), ''));

ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON workspaces
  USING (id = app_workspace_id()) WITH CHECK (id = app_workspace_id());
CREATE POLICY own_workspaces ON workspaces FOR SELECT USING (
  EXISTS (SELECT 1 FROM workspace_members m WHERE m.workspace_id = workspaces.id AND m.user_id = app_user_id())
  OR EXISTS (SELECT 1 FROM workspace_invites i WHERE i.workspace_id = workspaces.id AND i.email = app_verified_email())
);

-- ── Full text search over indexed tasks and comments ──

CREATE INDEX document_chunks_content_fts ON document_chunks USING gin (to_tsvector('english', content));
