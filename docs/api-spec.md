# Notch API

All paths start with `/api`. In development the same list, live, is at
<http://localhost:4000/api/docs>. Request bodies are validated with the schemas in
[`packages/shared/src/validation`](../packages/shared/src/validation/index.ts), and response
types are in [`packages/shared/src/types`](../packages/shared/src/types/index.ts).

## Conventions

- **Session.** `POST /api/auth/login` sets the cookie `notch.sid`. Writes with an `Origin`
  header other than `APP_URL` are refused.
- **Success.** `{ "success": true, "data": ... }`. Paginated lists add
  `"meta": { "total", "page", "limit", "totalPages" }` and take `?page=` and `?limit=` (up to 100).
  Status 204 has no body.
- **Errors.** `{ "success": false, "error": { "code", "message" }, "statusCode", "requestId" }`.
- **Workspaces.** A workspace you do not belong to answers 404, exactly like one that does not
  exist. A missing permission answers 403, and so does a reached plan limit (`PLAN_LIMIT`).
- **Rate limits.** Sign-in, sign-up and magic links: 10 per minute for each address and account.
  AI routes: 60 per minute for each address.

"Access" is `public`, `session` (any signed-in user) or the permission the member's role needs.

## Health

| Method | Path          | Access |                                         |
| ------ | ------------- | ------ | --------------------------------------- |
| GET    | `/api/health` | public | Whether the API and its database answer |

## Auth

| Method | Path                           | Access  |                                                             |
| ------ | ------------------------------ | ------- | ----------------------------------------------------------- |
| GET    | `/api/auth/providers`          | public  | Which sign-in methods this server offers besides a password |
| POST   | `/api/auth/register`           | public  | Create an account and sign in                               |
| POST   | `/api/auth/login`              | public  | Sign in with email and password                             |
| POST   | `/api/auth/logout`             | public  | Sign out                                                    |
| GET    | `/api/auth/session`            | session | The signed-in user with their workspaces and open invites   |
| POST   | `/api/auth/magic-link`         | public  | Send a sign-in link by email                                |
| POST   | `/api/auth/magic-link/verify`  | public  | Sign in with the token of a sign-in link                    |
| GET    | `/api/auth/:provider`          | public  | Start signing in with Google or GitHub                      |
| GET    | `/api/auth/:provider/callback` | public  | Where Google and GitHub return to                           |

## Workspaces

| Method | Path                                             | Access             |                                                   |
| ------ | ------------------------------------------------ | ------------------ | ------------------------------------------------- |
| POST   | `/api/workspaces`                                | session            | Create a workspace                                |
| GET    | `/api/workspaces`                                | session            | List the workspaces you belong to                 |
| GET    | `/api/invites`                                   | session            | List open invites for your verified email address |
| POST   | `/api/invites/:inviteId/accept`                  | session            | Accept an invite                                  |
| GET    | `/api/workspaces/:workspaceId/overview`          | `workspace:read`   | Task counts and recently changed tasks            |
| PATCH  | `/api/workspaces/:workspaceId`                   | `workspace:update` | Rename a workspace or change its address          |
| DELETE | `/api/workspaces/:workspaceId`                   | `workspace:delete` | Delete a workspace (owner only)                   |
| GET    | `/api/workspaces/:workspaceId/members`           | `member:read`      | List members                                      |
| PATCH  | `/api/workspaces/:workspaceId/members/:memberId` | `member:update`    | Change a member's role                            |
| DELETE | `/api/workspaces/:workspaceId/members/:memberId` | `member:delete`    | Remove a member                                   |
| GET    | `/api/workspaces/:workspaceId/invites`           | `member:invite`    | List open invites of the workspace                |
| POST   | `/api/workspaces/:workspaceId/invites`           | `member:invite`    | Invite someone by email address                   |
| DELETE | `/api/workspaces/:workspaceId/invites/:inviteId` | `member:invite`    | Revoke an invite                                  |

## Projects

| Method | Path                                               | Access           |                                                 |
| ------ | -------------------------------------------------- | ---------------- | ----------------------------------------------- |
| GET    | `/api/workspaces/:workspaceId/projects`            | `project:read`   | List projects with their boards and task counts |
| POST   | `/api/workspaces/:workspaceId/projects`            | `project:create` | Create a project                                |
| PATCH  | `/api/workspaces/:workspaceId/projects/:projectId` | `project:update` | Update a project                                |
| DELETE | `/api/workspaces/:workspaceId/projects/:projectId` | `project:delete` | Delete a project with its boards and tasks      |

## Boards

| Method | Path                                                             | Access         |                                         |
| ------ | ---------------------------------------------------------------- | -------------- | --------------------------------------- |
| POST   | `/api/workspaces/:workspaceId/boards`                            | `board:create` | Create a board with the default columns |
| GET    | `/api/workspaces/:workspaceId/boards`                            | `board:read`   | List boards                             |
| GET    | `/api/workspaces/:workspaceId/boards/:boardId`                   | `board:read`   | Get a board with its columns and tasks  |
| PATCH  | `/api/workspaces/:workspaceId/boards/:boardId`                   | `board:update` | Update a board                          |
| DELETE | `/api/workspaces/:workspaceId/boards/:boardId`                   | `board:delete` | Delete a board with its tasks           |
| POST   | `/api/workspaces/:workspaceId/boards/:boardId/columns`           | `board:manage` | Add a column                            |
| POST   | `/api/workspaces/:workspaceId/boards/:boardId/columns/reorder`   | `board:manage` | Put the columns in a new order          |
| PATCH  | `/api/workspaces/:workspaceId/boards/:boardId/columns/:columnId` | `board:manage` | Update a column                         |
| DELETE | `/api/workspaces/:workspaceId/boards/:boardId/columns/:columnId` | `board:manage` | Delete an empty column                  |

## Tasks

| Method | Path                                                           | Access        |                                                  |
| ------ | -------------------------------------------------------------- | ------------- | ------------------------------------------------ |
| POST   | `/api/workspaces/:workspaceId/tasks`                           | `task:create` | Create a task at the end of a column             |
| GET    | `/api/workspaces/:workspaceId/tasks`                           | `task:read`   | List tasks with filters, sorting and pagination  |
| POST   | `/api/workspaces/:workspaceId/tasks/bulk-update`               | `task:update` | Move, assign or prioritise several tasks at once |
| GET    | `/api/workspaces/:workspaceId/tasks/:taskId`                   | `task:read`   | Get a task with subtasks, checklist and comments |
| PATCH  | `/api/workspaces/:workspaceId/tasks/:taskId`                   | `task:update` | Update a task                                    |
| DELETE | `/api/workspaces/:workspaceId/tasks/:taskId`                   | `task:delete` | Delete a task                                    |
| POST   | `/api/workspaces/:workspaceId/tasks/:taskId/move`              | `task:update` | Move a task to an index of a column on its board |
| POST   | `/api/workspaces/:workspaceId/tasks/:taskId/assign`            | `task:assign` | Assign or unassign a task                        |
| POST   | `/api/workspaces/:workspaceId/tasks/:taskId/subtasks`          | `task:update` | Add a subtask                                    |
| PATCH  | `/api/workspaces/:workspaceId/tasks/:taskId/subtasks/:itemId`  | `task:update` | Rename or complete a subtask                     |
| DELETE | `/api/workspaces/:workspaceId/tasks/:taskId/subtasks/:itemId`  | `task:update` | Delete a subtask                                 |
| POST   | `/api/workspaces/:workspaceId/tasks/:taskId/checklist`         | `task:update` | Add a checklist item                             |
| PATCH  | `/api/workspaces/:workspaceId/tasks/:taskId/checklist/:itemId` | `task:update` | Rename or complete a checklist item              |
| DELETE | `/api/workspaces/:workspaceId/tasks/:taskId/checklist/:itemId` | `task:update` | Delete a checklist item                          |

## Labels

| Method | Path                                  | Access        |                |
| ------ | ------------------------------------- | ------------- | -------------- |
| GET    | `/api/workspaces/:workspaceId/labels` | `task:read`   | List labels    |
| POST   | `/api/workspaces/:workspaceId/labels` | `task:update` | Create a label |

## Comments

| Method | Path                                               | Access           |                                                 |
| ------ | -------------------------------------------------- | ---------------- | ----------------------------------------------- |
| POST   | `/api/workspaces/:workspaceId/comments`            | `comment:create` | Comment on a task or reply to a comment         |
| PATCH  | `/api/workspaces/:workspaceId/comments/:commentId` | `comment:create` | Edit your comment                               |
| DELETE | `/api/workspaces/:workspaceId/comments/:commentId` | `comment:create` | Delete your comment, or any comment as an admin |

## Notifications

| Method | Path                                                      | Access           |                                           |
| ------ | --------------------------------------------------------- | ---------------- | ----------------------------------------- |
| GET    | `/api/workspaces/:workspaceId/notifications`              | `workspace:read` | List your notifications in this workspace |
| GET    | `/api/workspaces/:workspaceId/notifications/unread-count` | `workspace:read` | Count your unread notifications           |
| PATCH  | `/api/workspaces/:workspaceId/notifications/read-all`     | `workspace:read` | Mark all your notifications as read       |
| PATCH  | `/api/workspaces/:workspaceId/notifications/:id/read`     | `workspace:read` | Mark one notification as read             |

## Billing

| Method | Path                                            | Access           |                                         |
| ------ | ----------------------------------------------- | ---------------- | --------------------------------------- |
| GET    | `/api/workspaces/:workspaceId/billing`          | `billing:read`   | Get plan, subscription status and usage |
| POST   | `/api/workspaces/:workspaceId/billing/checkout` | `billing:manage` | Create a Stripe Checkout session        |
| POST   | `/api/workspaces/:workspaceId/billing/portal`   | `billing:manage` | Create a Stripe customer portal session |

## Audit

| Method | Path                                 | Access       |                                             |
| ------ | ------------------------------------ | ------------ | ------------------------------------------- |
| GET    | `/api/workspaces/:workspaceId/audit` | `audit:read` | List audit log entries (Pro plan and above) |

## AI

| Method | Path                                                 | Access      |                                                  |
| ------ | ---------------------------------------------------- | ----------- | ------------------------------------------------ |
| GET    | `/api/workspaces/:workspaceId/ai/search`             | `ai:read`   | Search tasks and comments by keyword and meaning |
| POST   | `/api/workspaces/:workspaceId/ai/ask`                | `ai:create` | Ask a question about the workspace               |
| POST   | `/api/workspaces/:workspaceId/ai/generate-tasks`     | `ai:create` | Suggest tasks for a goal                         |
| GET    | `/api/workspaces/:workspaceId/ai/duplicates/:taskId` | `ai:read`   | Find tasks that look like duplicates             |

## Stripe webhook

`POST /api/webhooks/stripe`, authenticated by the `Stripe-Signature` header. Subscribe it to
`customer.subscription.created`, `customer.subscription.updated` and
`customer.subscription.deleted`; other events are acknowledged and ignored.

## Realtime

Socket.IO namespace `/ws` on the API's port, with the session cookie.

| Direction | Event              | Payload                                                |
| --------- | ------------------ | ------------------------------------------------------ |
| to server | `board:join`       | `{ workspaceId, boardId }`, acknowledged with `{ ok }` |
| to server | `board:leave`      |                                                        |
| to server | `typing`           | `{ taskId, typing }`                                   |
| to client | `ready`            | the session was accepted                               |
| to client | `board:changed`    | `{ boardId, taskId? }`: fetch it again                 |
| to client | `presence`         | everyone who views the board                           |
| to client | `typing`           | `{ taskId, typing, userId, name }`                     |
| to client | `notification:new` | `{ workspaceId }`                                      |
