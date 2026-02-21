import { PrismaClient } from '@prisma/client';
import { Redis } from 'ioredis';
import { randomUUID } from 'crypto';
import { getTestPrisma, getTestRedis } from './setup';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TestUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
}

export interface TestWorkspace {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
}

export interface TestSession {
  sessionId: string;
  userId: string;
  workspaceId: string;
  role: string;
  cookie: string;
}

export interface TestBoard {
  id: string;
  workspaceId: string;
  projectId: string;
  name: string;
}

export interface TestTask {
  id: string;
  workspaceId: string;
  boardId: string;
  columnId: string;
  title: string;
}

// ---------------------------------------------------------------------------
// Factory: Users
// ---------------------------------------------------------------------------

/**
 * Creates a test user in the database. Returns user data including the raw ID.
 * Password is always 'TestPassword123!' hashed with bcrypt.
 */
export async function createTestUser(
  overrides: Partial<{ email: string; name: string }> = {},
): Promise<TestUser> {
  const prisma = getTestPrisma();
  const id = randomUUID();
  const email = overrides.email || `test-${id.slice(0, 8)}@notch-test.com`;
  const name = overrides.name || `Test User ${id.slice(0, 8)}`;

  // Pre-computed bcrypt hash for 'TestPassword123!' with cost factor 4 (fast for tests)
  const passwordHash = '$2b$04$LkTFEHDQBKxH.ZkkCxGqCOQdZ3MYqBkBTOFcXqFfNJWz3z3z3z3z3';

  await prisma.user.create({
    data: {
      id,
      email,
      name,
      passwordHash,
      emailVerified: true,
    },
  });

  return { id, email, name, passwordHash };
}

// ---------------------------------------------------------------------------
// Factory: Workspaces
// ---------------------------------------------------------------------------

/**
 * Creates a test workspace and adds the owner as a member with 'owner' role.
 */
export async function createTestWorkspace(
  ownerId: string,
  overrides: Partial<{ name: string; slug: string }> = {},
): Promise<TestWorkspace> {
  const prisma = getTestPrisma();
  const id = randomUUID();
  const slug = overrides.slug || `test-ws-${id.slice(0, 8)}`;
  const name = overrides.name || `Test Workspace ${id.slice(0, 8)}`;

  await prisma.workspace.create({
    data: {
      id,
      name,
      slug,
      ownerId,
    },
  });

  // Add owner as workspace member
  await prisma.workspaceMember.create({
    data: {
      workspaceId: id,
      userId: ownerId,
      role: 'owner',
    },
  });

  // Create default free subscription
  await prisma.subscription.create({
    data: {
      workspaceId: id,
      stripeCustomerId: `cus_test_${id.slice(0, 12)}`,
      plan: 'free',
      status: 'active',
    },
  });

  // Create default entitlements
  await prisma.entitlement.create({
    data: {
      workspaceId: id,
      plan: 'free',
      taskLimit: 100,
      memberLimit: 3,
      aiQueryLimit: 10,
      storageLimitBytes: 104857600, // 100 MB
      features: {},
    },
  });

  return { id, name, slug, ownerId };
}

/**
 * Adds a user as a member of a workspace with the specified role.
 */
export async function addWorkspaceMember(
  workspaceId: string,
  userId: string,
  role: 'admin' | 'member' | 'viewer' = 'member',
): Promise<void> {
  const prisma = getTestPrisma();
  await prisma.workspaceMember.create({
    data: {
      workspaceId,
      userId,
      role,
    },
  });
}

// ---------------------------------------------------------------------------
// Factory: Projects, Boards, Columns, Tasks
// ---------------------------------------------------------------------------

/**
 * Creates a project within a workspace (requires tenant context).
 */
export async function createTestProject(
  workspaceId: string,
  createdBy: string,
  overrides: Partial<{ name: string }> = {},
): Promise<{ id: string; workspaceId: string; name: string }> {
  const prisma = getTestPrisma();
  const id = randomUUID();
  const name = overrides.name || `Test Project ${id.slice(0, 8)}`;

  await prisma.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceId}, true)`;

  await prisma.project.create({
    data: {
      id,
      workspaceId,
      name,
      createdBy,
    },
  });

  return { id, workspaceId, name };
}

/**
 * Creates a board with default columns (To Do, In Progress, Review, Done).
 */
export async function createTestBoard(
  workspaceId: string,
  projectId: string,
  createdBy: string,
  overrides: Partial<{ name: string }> = {},
): Promise<TestBoard> {
  const prisma = getTestPrisma();
  const id = randomUUID();
  const name = overrides.name || `Test Board ${id.slice(0, 8)}`;

  await prisma.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceId}, true)`;

  await prisma.board.create({
    data: {
      id,
      workspaceId,
      projectId,
      name,
      createdBy,
    },
  });

  // Create default columns
  const columnNames = ['To Do', 'In Progress', 'Review', 'Done'];
  for (let i = 0; i < columnNames.length; i++) {
    await prisma.column.create({
      data: {
        id: randomUUID(),
        workspaceId,
        boardId: id,
        name: columnNames[i],
        position: i,
      },
    });
  }

  return { id, workspaceId, projectId, name };
}

/**
 * Creates a task in the first column of a board.
 */
export async function createTestTask(
  workspaceId: string,
  boardId: string,
  reporterId: string,
  overrides: Partial<{ title: string; assigneeId: string; priority: string }> = {},
): Promise<TestTask> {
  const prisma = getTestPrisma();
  const id = randomUUID();
  const title = overrides.title || `Test Task ${id.slice(0, 8)}`;

  await prisma.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceId}, true)`;

  // Find the first column of the board
  const column = await prisma.column.findFirst({
    where: { boardId, workspaceId },
    orderBy: { position: 'asc' },
  });

  if (!column) {
    throw new Error(`No columns found for board ${boardId}`);
  }

  const board = await prisma.board.findUnique({ where: { id: boardId } });

  await prisma.task.create({
    data: {
      id,
      workspaceId,
      boardId,
      columnId: column.id,
      projectId: board!.projectId,
      title,
      reporterId,
      assigneeId: overrides.assigneeId,
      priority: overrides.priority || 'medium',
      position: 0,
    },
  });

  return { id, workspaceId, boardId, columnId: column.id, title };
}

// ---------------------------------------------------------------------------
// Session Management
// ---------------------------------------------------------------------------

/**
 * Creates a fake authenticated session in Redis and returns the session cookie.
 * This bypasses the actual login flow for testing purposes.
 */
export async function createAuthenticatedSession(
  userId: string,
  workspaceId: string,
  role: string = 'member',
): Promise<TestSession> {
  const redis = getTestRedis();
  const sessionId = `test_sid_${randomUUID()}`;

  const sessionData = {
    userId,
    email: `${userId.slice(0, 8)}@notch-test.com`,
    activeWorkspaceId: workspaceId,
    workspaces: [
      {
        workspaceId,
        slug: 'test',
        role,
      },
    ],
    csrfSecret: `csrf_${randomUUID()}`,
    createdAt: Date.now(),
    lastActivityAt: Date.now(),
  };

  await redis.set(
    `session:${sessionId}`,
    JSON.stringify(sessionData),
    'EX',
    3600, // 1 hour TTL for tests
  );

  const cookie = `notch.sid=s%3A${sessionId}`;

  return {
    sessionId,
    userId,
    workspaceId,
    role,
    cookie,
  };
}

// ---------------------------------------------------------------------------
// Tenant Context
// ---------------------------------------------------------------------------

/**
 * Sets the PostgreSQL session variable for RLS tenant isolation.
 * Must be called within a transaction for SET LOCAL semantics.
 */
export async function setTenantContext(
  prisma: PrismaClient,
  workspaceId: string,
): Promise<void> {
  await prisma.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceId}, true)`;
}

// ---------------------------------------------------------------------------
// Cleanup
// ---------------------------------------------------------------------------

/**
 * Deletes all test data from all tables. Called in afterAll or between test suites.
 * Uses TRUNCATE CASCADE for speed in test environments.
 */
export async function cleanupAll(): Promise<void> {
  const prisma = getTestPrisma();
  const redis = getTestRedis();

  // Truncate all tables in dependency order
  await prisma.$executeRaw`
    TRUNCATE TABLE
      embeddings,
      audit_logs,
      notifications,
      task_labels,
      subtasks,
      comments,
      tasks,
      columns,
      boards,
      projects,
      labels,
      entitlements,
      subscriptions,
      stripe_events,
      workspace_members,
      workspaces,
      oauth_accounts,
      users
    CASCADE
  `;

  // Flush Redis
  await redis.flushdb();
}
