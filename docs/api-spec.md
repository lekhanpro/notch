# Notch API Specification

## Base URL

```
Production:  https://api.notch.app/v1
Staging:     https://api-staging.notch.app/v1
Development: http://localhost:3001/v1
```

## Common Headers

| Header           | Required | Description                                    |
| ---------------- | -------- | ---------------------------------------------- |
| `Cookie`         | Yes      | Session cookie (`notch.sid=xxx`)               |
| `X-CSRF-Token`   | Mutations| CSRF token for POST/PUT/PATCH/DELETE           |
| `X-Request-Id`   | No       | Client-generated request ID for tracing        |
| `X-Workspace-Id` | No       | Override active workspace (must be a member)   |
| `Accept`         | No       | `application/json` (default)                   |

## Response Envelope

### Success Response

```json
{
  "ok": true,
  "data": { ... },
  "meta": {
    "requestId": "req_abc123",
    "timestamp": "2025-01-15T10:30:00.000Z"
  }
}
```

### Error Response

```json
{
  "ok": false,
  "error": {
    "code": "FORBIDDEN",
    "message": "You do not have permission to access this resource",
    "details": [
      {
        "field": "boardId",
        "issue": "User lacks 'read' permission on this board"
      }
    ]
  },
  "meta": {
    "requestId": "req_abc123",
    "timestamp": "2025-01-15T10:30:00.000Z"
  }
}
```

### Paginated Response

```json
{
  "ok": true,
  "data": [ ... ],
  "pagination": {
    "cursor": "eyJpZCI6IjEyMyIsImNyZWF0ZWRBdCI6IjIwMjUtMDEtMTVUMTA6MzA6MDAuMDAwWiJ9",
    "hasMore": true,
    "totalCount": 247
  },
  "meta": {
    "requestId": "req_abc123",
    "timestamp": "2025-01-15T10:30:00.000Z"
  }
}
```

## Error Codes

| Code                    | HTTP Status | Description                            |
| ----------------------- | ----------- | -------------------------------------- |
| `VALIDATION_ERROR`      | 400         | Request body validation failed         |
| `UNAUTHORIZED`          | 401         | Missing or invalid session             |
| `FORBIDDEN`             | 403         | Insufficient permissions               |
| `NOT_FOUND`             | 404         | Resource does not exist                |
| `CONFLICT`              | 409         | Resource already exists                |
| `RATE_LIMITED`          | 429         | Too many requests                      |
| `ENTITLEMENT_EXCEEDED`  | 403         | Plan limit reached                     |
| `INTERNAL_ERROR`        | 500         | Unexpected server error                |

## Rate Limiting

Rate limit headers are included in every response:

```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 1705312260
```

| Scope            | Limit               | Window   |
| ---------------- | ------------------- | -------- |
| General API      | 100 requests        | 1 minute |
| Auth endpoints   | 10 requests         | 1 minute |
| AI endpoints     | 20 requests         | 1 minute |
| Webhook ingress  | 1000 requests       | 1 minute |

---

## Authentication

### POST /v1/auth/register

Create a new user account.

- **Auth**: None
- **Rate Limit**: 5/min per IP

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "SecureP@ss123",
  "name": "Jane Doe"
}
```

**Response (201):**
```json
{
  "ok": true,
  "data": {
    "user": {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "email": "user@example.com",
      "name": "Jane Doe",
      "createdAt": "2025-01-15T10:30:00.000Z"
    }
  }
}
```

### POST /v1/auth/login

Authenticate with email and password.

- **Auth**: None
- **Rate Limit**: 5/min per IP

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "SecureP@ss123"
}
```

**Response (200):** Sets `notch.sid` cookie. Returns user and CSRF token.
```json
{
  "ok": true,
  "data": {
    "user": {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "email": "user@example.com",
      "name": "Jane Doe"
    },
    "csrfToken": "abc123xyz",
    "workspaces": [
      {
        "workspaceId": "660e8400-e29b-41d4-a716-446655440001",
        "slug": "acme",
        "name": "Acme Corp",
        "role": "admin"
      }
    ]
  }
}
```

### POST /v1/auth/logout

Destroy the current session.

- **Auth**: Required
- **CSRF**: Required

**Response (200):**
```json
{
  "ok": true,
  "data": { "message": "Logged out" }
}
```

### POST /v1/auth/magic-link

Send a magic link email for passwordless login.

- **Auth**: None
- **Rate Limit**: 3/15min per email

**Request Body:**
```json
{
  "email": "user@example.com"
}
```

**Response (200):**
```json
{
  "ok": true,
  "data": { "message": "Check your email for a login link" }
}
```

### GET /v1/auth/magic-link/verify?token=xxx

Verify a magic link token and create a session.

- **Auth**: None

**Response (200):** Sets `notch.sid` cookie.

### GET /v1/auth/google

Redirect to Google OAuth.

- **Auth**: None

### GET /v1/auth/google/callback

Google OAuth callback handler.

- **Auth**: None

### GET /v1/auth/github

Redirect to GitHub OAuth.

- **Auth**: None

### GET /v1/auth/github/callback

GitHub OAuth callback handler.

- **Auth**: None

### GET /v1/auth/me

Get current authenticated user and active workspace.

- **Auth**: Required

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "user": {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "email": "user@example.com",
      "name": "Jane Doe",
      "avatarUrl": "https://cdn.notch.app/avatars/550e8400.jpg"
    },
    "activeWorkspace": {
      "workspaceId": "660e8400-e29b-41d4-a716-446655440001",
      "slug": "acme",
      "name": "Acme Corp",
      "role": "admin"
    }
  }
}
```

### POST /v1/auth/workspace/:workspaceId/switch

Switch the active workspace in the current session.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: Must be a member of the target workspace

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "activeWorkspaceId": "660e8400-e29b-41d4-a716-446655440001",
    "role": "admin"
  }
}
```

---

## Workspaces

### POST /v1/workspaces

Create a new workspace.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: Any authenticated user

**Request Body:**
```json
{
  "name": "Acme Corp",
  "slug": "acme"
}
```

**Response (201):**
```json
{
  "ok": true,
  "data": {
    "id": "660e8400-e29b-41d4-a716-446655440001",
    "name": "Acme Corp",
    "slug": "acme",
    "ownerId": "550e8400-e29b-41d4-a716-446655440000",
    "createdAt": "2025-01-15T10:30:00.000Z"
  }
}
```

### GET /v1/workspaces/:workspaceId

Get workspace details.

- **Auth**: Required
- **Permissions**: `workspace:read` (member, admin, owner)

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "id": "660e8400-e29b-41d4-a716-446655440001",
    "name": "Acme Corp",
    "slug": "acme",
    "ownerId": "550e8400-e29b-41d4-a716-446655440000",
    "plan": "pro",
    "memberCount": 12,
    "createdAt": "2025-01-15T10:30:00.000Z"
  }
}
```

### PATCH /v1/workspaces/:workspaceId

Update workspace settings.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `workspace:update` (admin, owner)

**Request Body:**
```json
{
  "name": "Acme Corporation"
}
```

### GET /v1/workspaces/:workspaceId/members

List workspace members.

- **Auth**: Required
- **Permissions**: `workspace:read` (member, admin, owner)
- **Pagination**: Cursor-based

**Query Params:** `?cursor=xxx&limit=50`

**Response (200):**
```json
{
  "ok": true,
  "data": [
    {
      "userId": "550e8400-e29b-41d4-a716-446655440000",
      "name": "Jane Doe",
      "email": "jane@acme.com",
      "role": "admin",
      "joinedAt": "2025-01-15T10:30:00.000Z"
    }
  ],
  "pagination": {
    "cursor": "eyJpZCI6IjEyMyJ9",
    "hasMore": false,
    "totalCount": 12
  }
}
```

### POST /v1/workspaces/:workspaceId/members/invite

Invite a user to the workspace.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `workspace:invite` (admin, owner)

**Request Body:**
```json
{
  "email": "bob@acme.com",
  "role": "member"
}
```

### PATCH /v1/workspaces/:workspaceId/members/:userId/role

Update a member's role.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `workspace:manage_roles` (owner only)

**Request Body:**
```json
{
  "role": "admin"
}
```

### DELETE /v1/workspaces/:workspaceId/members/:userId

Remove a member from the workspace.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `workspace:remove_member` (admin, owner)

---

## Projects

### POST /v1/projects

Create a project within the active workspace.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `project:create` (member, admin, owner)

**Request Body:**
```json
{
  "name": "Q1 Product Launch",
  "description": "All tasks related to the Q1 launch",
  "color": "#3B82F6"
}
```

**Response (201):**
```json
{
  "ok": true,
  "data": {
    "id": "770e8400-e29b-41d4-a716-446655440002",
    "workspaceId": "660e8400-e29b-41d4-a716-446655440001",
    "name": "Q1 Product Launch",
    "description": "All tasks related to the Q1 launch",
    "color": "#3B82F6",
    "createdBy": "550e8400-e29b-41d4-a716-446655440000",
    "createdAt": "2025-01-15T10:30:00.000Z"
  }
}
```

### GET /v1/projects

List projects in the active workspace.

- **Auth**: Required
- **Permissions**: `project:read` (member, admin, owner)
- **Pagination**: Cursor-based

### GET /v1/projects/:projectId

Get project details.

- **Auth**: Required
- **Permissions**: `project:read`

### PATCH /v1/projects/:projectId

Update project details.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `project:update` (admin, owner, project creator)

### DELETE /v1/projects/:projectId

Archive a project (soft delete).

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `project:delete` (admin, owner)

---

## Boards

### POST /v1/projects/:projectId/boards

Create a board within a project.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `board:create` (member, admin, owner)

**Request Body:**
```json
{
  "name": "Sprint 12",
  "description": "Jan 15 - Jan 29 sprint"
}
```

**Response (201):**
```json
{
  "ok": true,
  "data": {
    "id": "880e8400-e29b-41d4-a716-446655440003",
    "projectId": "770e8400-e29b-41d4-a716-446655440002",
    "workspaceId": "660e8400-e29b-41d4-a716-446655440001",
    "name": "Sprint 12",
    "description": "Jan 15 - Jan 29 sprint",
    "createdBy": "550e8400-e29b-41d4-a716-446655440000",
    "createdAt": "2025-01-15T10:30:00.000Z"
  }
}
```

### GET /v1/projects/:projectId/boards

List boards in a project.

- **Auth**: Required
- **Permissions**: `board:read`

### GET /v1/boards/:boardId

Get board with columns and tasks (full board view).

- **Auth**: Required
- **Permissions**: `board:read`

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "id": "880e8400-e29b-41d4-a716-446655440003",
    "name": "Sprint 12",
    "columns": [
      {
        "id": "col-001",
        "name": "To Do",
        "position": 0,
        "tasks": [
          {
            "id": "task-001",
            "title": "Design login page",
            "position": 0,
            "priority": "high",
            "assignee": {
              "id": "user-001",
              "name": "Jane Doe",
              "avatarUrl": "https://cdn.notch.app/avatars/user-001.jpg"
            },
            "labels": [
              { "id": "label-001", "name": "frontend", "color": "#3B82F6" }
            ],
            "commentCount": 3,
            "subtaskCount": 2,
            "subtaskDoneCount": 1,
            "dueDate": "2025-01-20T00:00:00.000Z"
          }
        ]
      }
    ]
  }
}
```

### PATCH /v1/boards/:boardId

Update board settings.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `board:update` (admin, owner, board creator)

### DELETE /v1/boards/:boardId

Archive a board (soft delete).

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `board:delete` (admin, owner)

---

## Columns

### POST /v1/boards/:boardId/columns

Create a column on a board.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `board:update` (member, admin, owner)

**Request Body:**
```json
{
  "name": "In Progress",
  "position": 1,
  "wipLimit": 5
}
```

### PATCH /v1/boards/:boardId/columns/:columnId

Update column (rename, reorder, WIP limit).

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `board:update`

### PATCH /v1/boards/:boardId/columns/reorder

Reorder all columns on a board.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `board:update`

**Request Body:**
```json
{
  "columnOrder": ["col-001", "col-003", "col-002", "col-004"]
}
```

### DELETE /v1/boards/:boardId/columns/:columnId

Delete a column (must be empty or specify target column for tasks).

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `board:update` (admin, owner)

---

## Tasks

### POST /v1/tasks

Create a task.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `task:create` (member, admin, owner)
- **Entitlement**: `task_limit` check

**Request Body:**
```json
{
  "title": "Implement user onboarding flow",
  "description": "Create a step-by-step onboarding wizard for new users",
  "boardId": "880e8400-e29b-41d4-a716-446655440003",
  "columnId": "col-001",
  "assigneeId": "550e8400-e29b-41d4-a716-446655440000",
  "priority": "high",
  "dueDate": "2025-01-25T00:00:00.000Z",
  "labelIds": ["label-001", "label-002"]
}
```

**Response (201):**
```json
{
  "ok": true,
  "data": {
    "id": "990e8400-e29b-41d4-a716-446655440004",
    "workspaceId": "660e8400-e29b-41d4-a716-446655440001",
    "boardId": "880e8400-e29b-41d4-a716-446655440003",
    "columnId": "col-001",
    "title": "Implement user onboarding flow",
    "description": "Create a step-by-step onboarding wizard for new users",
    "position": 0,
    "priority": "high",
    "status": "open",
    "assignee": {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "name": "Jane Doe"
    },
    "labels": [
      { "id": "label-001", "name": "frontend", "color": "#3B82F6" }
    ],
    "dueDate": "2025-01-25T00:00:00.000Z",
    "createdBy": "550e8400-e29b-41d4-a716-446655440000",
    "createdAt": "2025-01-15T10:30:00.000Z"
  }
}
```

### GET /v1/tasks/:taskId

Get task details with subtasks, labels, and recent comments.

- **Auth**: Required
- **Permissions**: `task:read`

### PATCH /v1/tasks/:taskId

Update task fields.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `task:update` (assignee, member, admin, owner)

**Request Body (partial update):**
```json
{
  "title": "Updated title",
  "priority": "medium",
  "dueDate": "2025-02-01T00:00:00.000Z"
}
```

### PATCH /v1/tasks/:taskId/move

Move a task between columns or boards.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `task:update`

**Request Body:**
```json
{
  "targetColumnId": "col-002",
  "position": 2
}
```

### DELETE /v1/tasks/:taskId

Archive a task (soft delete).

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `task:delete` (admin, owner, task creator)

### GET /v1/tasks

List tasks with filters.

- **Auth**: Required
- **Permissions**: `task:read`
- **Pagination**: Cursor-based

**Query Params:** `?boardId=xxx&columnId=xxx&assigneeId=xxx&priority=high&status=open&labelId=xxx&cursor=xxx&limit=50`

---

## Subtasks

### POST /v1/tasks/:taskId/subtasks

Create a subtask.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `task:update`

**Request Body:**
```json
{
  "title": "Design wireframes",
  "position": 0
}
```

### PATCH /v1/tasks/:taskId/subtasks/:subtaskId

Update a subtask (title, completed status).

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `task:update`

**Request Body:**
```json
{
  "completed": true
}
```

### DELETE /v1/tasks/:taskId/subtasks/:subtaskId

Delete a subtask.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `task:update`

---

## Comments

### POST /v1/tasks/:taskId/comments

Add a comment to a task.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `comment:create` (member, admin, owner)

**Request Body:**
```json
{
  "content": "I've started working on the wireframes. @jane can you review?"
}
```

**Response (201):**
```json
{
  "ok": true,
  "data": {
    "id": "aa0e8400-e29b-41d4-a716-446655440005",
    "taskId": "990e8400-e29b-41d4-a716-446655440004",
    "content": "I've started working on the wireframes. @jane can you review?",
    "author": {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "name": "Jane Doe",
      "avatarUrl": "https://cdn.notch.app/avatars/user-001.jpg"
    },
    "mentions": ["user-002"],
    "createdAt": "2025-01-15T11:00:00.000Z"
  }
}
```

### GET /v1/tasks/:taskId/comments

List comments on a task.

- **Auth**: Required
- **Permissions**: `comment:read`
- **Pagination**: Cursor-based

### PATCH /v1/tasks/:taskId/comments/:commentId

Edit a comment.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: Comment author only (or admin/owner)

### DELETE /v1/tasks/:taskId/comments/:commentId

Delete a comment.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: Comment author (or admin/owner)

---

## Labels

### POST /v1/labels

Create a workspace-level label.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `label:create` (member, admin, owner)

**Request Body:**
```json
{
  "name": "bug",
  "color": "#EF4444"
}
```

### GET /v1/labels

List workspace labels.

- **Auth**: Required
- **Permissions**: `label:read`

### PATCH /v1/labels/:labelId

Update a label.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `label:update` (admin, owner)

### DELETE /v1/labels/:labelId

Delete a label.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `label:delete` (admin, owner)

---

## Notifications

### GET /v1/notifications

List notifications for the current user.

- **Auth**: Required
- **Pagination**: Cursor-based

**Query Params:** `?unreadOnly=true&cursor=xxx&limit=20`

**Response (200):**
```json
{
  "ok": true,
  "data": [
    {
      "id": "notif-001",
      "type": "task_assigned",
      "title": "You were assigned to \"Design login page\"",
      "resourceType": "task",
      "resourceId": "990e8400-e29b-41d4-a716-446655440004",
      "actorId": "user-002",
      "actorName": "Bob Smith",
      "read": false,
      "createdAt": "2025-01-15T11:00:00.000Z"
    }
  ],
  "pagination": {
    "cursor": "eyJpZCI6IjEyMyJ9",
    "hasMore": true,
    "totalCount": 48
  }
}
```

### PATCH /v1/notifications/:notificationId/read

Mark a notification as read.

- **Auth**: Required
- **CSRF**: Required

### POST /v1/notifications/read-all

Mark all notifications as read.

- **Auth**: Required
- **CSRF**: Required

---

## Billing

### GET /v1/billing/subscription

Get current workspace subscription details.

- **Auth**: Required
- **Permissions**: `billing:read` (admin, owner)

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "plan": "pro",
    "status": "active",
    "seatCount": 10,
    "currentPeriodStart": "2025-01-01T00:00:00.000Z",
    "currentPeriodEnd": "2025-02-01T00:00:00.000Z",
    "cancelAtPeriodEnd": false,
    "usage": {
      "tasks": { "used": 847, "limit": 10000 },
      "members": { "used": 8, "limit": 25 },
      "aiQueries": { "used": 123, "limit": 500 },
      "storage": { "usedBytes": 2147483648, "limitBytes": 10737418240 }
    }
  }
}
```

### POST /v1/billing/checkout

Create a Stripe Checkout session for plan upgrade.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `billing:manage` (owner)

**Request Body:**
```json
{
  "plan": "business",
  "seatCount": 25
}
```

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "checkoutUrl": "https://checkout.stripe.com/c/pay/cs_live_xxx"
  }
}
```

### POST /v1/billing/portal

Create a Stripe Customer Portal session.

- **Auth**: Required
- **CSRF**: Required
- **Permissions**: `billing:manage` (owner)

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "portalUrl": "https://billing.stripe.com/p/session/xxx"
  }
}
```

### GET /v1/billing/invoices

List invoice history.

- **Auth**: Required
- **Permissions**: `billing:read` (admin, owner)
- **Pagination**: Cursor-based

### POST /v1/webhooks/stripe

Stripe webhook endpoint.

- **Auth**: Stripe signature verification (not session-based)
- **Rate Limit**: 1000/min
- **Idempotency**: Duplicate events rejected via `event_id`

---

## AI Features

### POST /v1/ai/search

Semantic + keyword hybrid search across workspace content.

- **Auth**: Required
- **Permissions**: Results filtered by user's board access
- **Entitlement**: `ai_queries` limit check

**Request Body:**
```json
{
  "query": "tasks related to user authentication",
  "resourceTypes": ["task", "comment"],
  "limit": 10
}
```

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "results": [
      {
        "resourceType": "task",
        "resourceId": "990e8400-e29b-41d4-a716-446655440004",
        "title": "Implement SSO authentication",
        "preview": "Set up SAML-based single sign-on for enterprise...",
        "score": 0.92,
        "board": { "id": "board-001", "name": "Sprint 12" },
        "project": { "id": "proj-001", "name": "Q1 Launch" }
      }
    ],
    "queryTokensUsed": 1
  }
}
```

### POST /v1/ai/suggest

Get task suggestions (duplicates, related tasks, auto-labels).

- **Auth**: Required
- **Permissions**: Results filtered by user's board access
- **Entitlement**: `ai_queries` limit check

**Request Body:**
```json
{
  "taskId": "990e8400-e29b-41d4-a716-446655440004",
  "type": "related"
}
```

### POST /v1/ai/summarize

Summarize project or board status.

- **Auth**: Required
- **Permissions**: `board:read` on the target board
- **Entitlement**: `ai_queries` limit check

**Request Body:**
```json
{
  "boardId": "880e8400-e29b-41d4-a716-446655440003",
  "type": "sprint_status"
}
```

---

## Audit Log

### GET /v1/audit-log

Query audit log entries for the workspace.

- **Auth**: Required
- **Permissions**: `audit:read` (admin, owner)
- **Pagination**: Cursor-based

**Query Params:** `?actorId=xxx&action=task.created&resourceType=task&from=2025-01-01&to=2025-01-31&cursor=xxx&limit=50`

**Response (200):**
```json
{
  "ok": true,
  "data": [
    {
      "id": "audit-001",
      "workspaceId": "660e8400-e29b-41d4-a716-446655440001",
      "actorId": "550e8400-e29b-41d4-a716-446655440000",
      "actorName": "Jane Doe",
      "action": "task.created",
      "resourceType": "task",
      "resourceId": "990e8400-e29b-41d4-a716-446655440004",
      "beforeState": null,
      "afterState": {
        "title": "Implement user onboarding flow",
        "priority": "high",
        "columnId": "col-001"
      },
      "ipAddress": "203.0.113.42",
      "requestId": "req_abc123",
      "createdAt": "2025-01-15T10:30:00.000Z"
    }
  ],
  "pagination": {
    "cursor": "eyJpZCI6IjEyMyJ9",
    "hasMore": true,
    "totalCount": 1847
  }
}
```

### GET /v1/audit-log/export

Export audit log as CSV.

- **Auth**: Required
- **Permissions**: `audit:export` (owner)

**Query Params:** `?from=2025-01-01&to=2025-01-31`

**Response (200):** Returns CSV file with `Content-Type: text/csv`.
