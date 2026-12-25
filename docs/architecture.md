# Architecture

```
Browser ── HTTP ──> Next.js (apps/web) ── /api/* ──> NestJS (apps/api) ──> PostgreSQL + pgvector
   │                                                   │        │
   └──────────────── WebSocket /ws ────────────────────┘        ├──> Redis (sessions, Socket.IO relay)
                                                                └──> optional: SMTP, Stripe, OpenAI,
                                                                     Google and GitHub sign-in
```

The browser loads pages and calls the API through one origin: Next.js forwards `/api` to NestJS,
so the session cookie is first-party. Only the WebSocket goes to the API directly.

`packages/shared` holds what both sides must agree on: roles and permissions, plan limits, request
schemas and response types.

## Tenant isolation

A tenant is a workspace. Several independent checks stand between two workspaces:

1. **Access guard** (`common/access/access.guard.ts`). It is global and closed by default. A route
   needs a session unless it is marked `@Public()`. A route with `:workspaceId` also needs
   membership and must declare a permission; one that forgets to fails on every request.
2. **Queries** filter by `workspaceId` themselves.
3. **Row level security.** Every table with a `workspace_id` has a policy that compares it with
   `app.workspace_id`, which `PrismaService.withTenant()` sets for one transaction. Unset, it
   matches no row.
4. **Foreign keys** between tenant tables include `workspace_id`, so a task cannot point to a
   column of another workspace, not even through the owner role.

Row level security does not apply to superusers, to roles with `BYPASSRLS` or to table owners.
There are therefore two roles: `notch` owns the schema and runs migrations, and `notch_app`, which
the API signs in as, owns nothing. **The API refuses to start** if its role is exempt or if a table
with `workspace_id` has no policy.

A few reads happen before a workspace is known. They have narrow policies of their own: your own
memberships and workspaces, open invites for your verified address, and the billing customer of a
verified Stripe event.

`users`, `oauth_accounts`, `magic_link_tokens` and `processed_webhook_events` belong to no
workspace and are guarded by the code alone.

### Adding a tenant table

Give it `workspaceId` and reference its parents by `[workspaceId, id]` in `schema.prisma`. In the
migration, grant access to `notch_app`, enable **and force** row level security, and add the
`tenant_isolation` policy. If you forget the policy, the isolation tests fail and the API does not
start.

## Sessions and sign-in

- Sessions live in Redis; the cookie is `HttpOnly`, `SameSite=Lax` and `Secure` in production.
  Signing in always creates a new session id.
- Against CSRF, writes whose `Origin` is not `APP_URL` are refused, on top of `SameSite`.
- `users.session_version` revokes all sessions of a user at once.
- An address counts as verified after a magic link or a provider sign-in. If the account was
  unverified until then, its password and sessions are dropped, because someone else may have
  registered it. Invites can only be accepted with a verified address.

## Realtime

Socket.IO reads the same session cookie. A socket follows one board at a time, after the same
membership check as HTTP. Events only say that something changed; the browser then fetches it
through the API. Room names start with the workspace id, and Redis relays events between API
instances. Removing a member or signing out closes the sockets.

## Billing

`customer.subscription.*` events are the only thing that changes a plan. The event id is stored in
the same transaction as the change, so an event applies once and a failed one can be retried. Events
older than the last one applied are ignored. Plan limits are checked with the workspace row locked.

## Search and AI

Tasks and comments are copied to `document_chunks` in the transaction that changes them. Keyword
search (PostgreSQL full text) always works. With `OPENAI_API_KEY`, embeddings are added in the
background, and both rankings are merged by reciprocal rank fusion. With `OPENAI_CHAT_MODEL`, "Ask"
sends the best ten hits of the workspace to the model; without it, it lists them. Every member who
may use AI may read the whole workspace, so there is no narrower permission to apply.

## Known limits

- No background job queue. Email and embeddings are sent from the API process. A failed embedding is
  retried with the next change in the workspace; a failed email is only logged.
- Rate limits are counted in memory, per API instance.
- Vector search scans the workspace's chunks without an index.
- Access is by workspace. `project_members` and `notification_preferences` exist in the schema but
  nothing uses them yet.
