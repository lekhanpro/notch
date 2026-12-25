# Notch

Multi-tenant task management: Kanban boards that update live, with every workspace isolated from the
others by PostgreSQL row level security.

[Project page](https://lekhanpro.github.io/notch/) ·
[Architecture](docs/architecture.md) · [API](docs/api-spec.md) · [Decision records](docs/adrs)

## Features

- **Tenant isolation.** One shared database. The API signs in with a role that row level security
  applies to, and refuses to start with any other.
- **Boards.** Drag and drop by mouse or keyboard, WIP limits, labels, priorities, due dates,
  subtasks, comments with replies.
- **Live.** Changes, who is viewing and who is typing arrive over Socket.IO, relayed by Redis
  between API instances.
- **Roles.** Owner, admin, member and guest, checked by the server on every route.
- **Search.** Keyword search over tasks and comments. With an OpenAI key also by meaning, and with a
  chat model it answers questions from your workspace, citing its sources.
- **Billing.** Stripe Checkout, customer portal and webhooks; plan limits enforced by the server.
- **Audit log** of every change in a workspace, append-only at the database level.
- **Sign-in** by password, magic link, Google or GitHub. **Notifications** for assignments and
  comments.

Stack: Next.js 16, React 19, Tailwind CSS 4, NestJS 12, Prisma 7, PostgreSQL with pgvector, Redis,
Turborepo.

## Run it

You need Node.js 22.12 or newer, pnpm 11 and Docker.

```bash
git clone https://github.com/lekhanpro/notch.git
cd notch
pnpm install
cp .env.example .env
pnpm docker:up     # PostgreSQL, Redis and Mailpit
pnpm db:migrate    # tables and row level security
pnpm db:seed       # two sample workspaces
pnpm dev
```

- Web app: <http://localhost:3000>
- API and its documentation: <http://localhost:4000/api/docs>
- Mailpit, which catches all email: <http://localhost:8025>

The seed creates these accounts, all with the password `Password123!`:

| Email | Workspaces |
| --- | --- |
| alice@acme.com | Acme Corp (owner) |
| bob@acme.com | Acme Corp (admin) |
| charlie@startup.com | Startup Inc (owner) |
| diana@startup.com | Startup Inc (admin), Acme Corp (member) |

Google and GitHub sign-in, Stripe and OpenAI are optional. Each is off until its variables in `.env`
are set.

## Test it

```bash
pnpm lint
pnpm check    # types
pnpm test     # unit tests, no services needed
```

The other two suites use a database of their own, `notch_test`, which Docker creates:

```bash
export DATABASE_URL=postgresql://notch_app:notch_app@localhost:5432/notch_test
export DATABASE_ADMIN_URL=postgresql://notch:notch@localhost:5432/notch_test
pnpm db:migrate && pnpm db:seed
pnpm test:integration

pnpm --filter @notch/web exec playwright install chromium
pnpm test:e2e
```

The integration tests start the real API. Among other things they call every workspace route as a
member of another workspace and query every tenant table as the wrong tenant.

## Layout

```
apps/web          Next.js app, end-to-end tests in e2e/
apps/api          NestJS API, Prisma schema and migrations, integration tests in test/
packages/shared   roles, plan limits, validation schemas and API types for both
infra             Docker Compose for development
docs              architecture, API, decision records, project page
```

## Deploy it

`pnpm build`, then run `node apps/api/dist/main.js` and `pnpm --filter @notch/web start`.

- Run `pnpm db:migrate` with `DATABASE_ADMIN_URL` before the API starts. The migration creates the
  role `notch_app` without a password if it does not exist. Give it one with
  `ALTER ROLE notch_app LOGIN PASSWORD '...'` and use that role in `DATABASE_URL`.
- Set `NODE_ENV=production`, `SESSION_SECRET`, `APP_URL`, `DATABASE_URL` and `REDIS_URL` for the API.
  It does not start without them. `TRUST_PROXY` is the number of proxies in front of it.
- `API_URL` and `NEXT_PUBLIC_SOCKET_URL` are read when the web app is **built**.
- If web app and API are on different subdomains, set `COOKIE_DOMAIN` to their common domain, or the
  WebSocket is not signed in.
- Point a Stripe webhook at `/api/webhooks/stripe` with the three `customer.subscription` events
  `created`, `updated` and `deleted`.

There are no container images or deployment pipelines in this repository.

## License

Proprietary. All rights reserved.
