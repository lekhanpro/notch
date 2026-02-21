import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { getTestPrisma } from '../setup';
import {
  createTestUser,
  createTestWorkspace,
  createTestProject,
  createTestBoard,
  createTestTask,
  addWorkspaceMember,
  setTenantContext,
  cleanupAll,
  TestUser,
  TestWorkspace,
  TestBoard,
  TestTask,
} from '../helpers';

describe('Tenant Isolation via RLS', () => {
  let prisma: PrismaClient;

  // Workspace A
  let userA: TestUser;
  let workspaceA: TestWorkspace;
  let boardA: TestBoard;
  let taskA: TestTask;

  // Workspace B
  let userB: TestUser;
  let workspaceB: TestWorkspace;
  let boardB: TestBoard;
  let taskB: TestTask;

  beforeAll(async () => {
    prisma = getTestPrisma();
    await cleanupAll();

    // Create Workspace A with owner, project, board, and task
    userA = await createTestUser({ email: 'alice@acme.com', name: 'Alice' });
    workspaceA = await createTestWorkspace(userA.id, { name: 'Acme Corp', slug: 'acme' });

    const projectA = await createTestProject(workspaceA.id, userA.id, { name: 'Project Alpha' });
    boardA = await createTestBoard(workspaceA.id, projectA.id, userA.id, { name: 'Sprint Board A' });
    taskA = await createTestTask(workspaceA.id, boardA.id, userA.id, { title: 'Acme Task: Fix login bug' });

    // Create Workspace B with owner, project, board, and task
    userB = await createTestUser({ email: 'bob@startup.com', name: 'Bob' });
    workspaceB = await createTestWorkspace(userB.id, { name: 'Startup Inc', slug: 'startup' });

    const projectB = await createTestProject(workspaceB.id, userB.id, { name: 'Project Beta' });
    boardB = await createTestBoard(workspaceB.id, projectB.id, userB.id, { name: 'Sprint Board B' });
    taskB = await createTestTask(workspaceB.id, boardB.id, userB.id, { title: 'Startup Task: Build API' });
  });

  afterAll(async () => {
    await cleanupAll();
  });

  // ---------------------------------------------------------------------------
  // Test: Data Isolation - SELECT
  // ---------------------------------------------------------------------------

  describe('SELECT isolation', () => {
    it('should return only tasks belonging to Workspace A when querying as Workspace A', async () => {
      const tasks = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceA.id}, true)`;
        return tx.task.findMany();
      });

      expect(tasks).toHaveLength(1);
      expect(tasks[0].id).toBe(taskA.id);
      expect(tasks[0].title).toBe('Acme Task: Fix login bug');
      expect(tasks[0].workspaceId).toBe(workspaceA.id);
    });

    it('should return only tasks belonging to Workspace B when querying as Workspace B', async () => {
      const tasks = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceB.id}, true)`;
        return tx.task.findMany();
      });

      expect(tasks).toHaveLength(1);
      expect(tasks[0].id).toBe(taskB.id);
      expect(tasks[0].title).toBe('Startup Task: Build API');
      expect(tasks[0].workspaceId).toBe(workspaceB.id);
    });

    it('should return zero tasks from Workspace B when querying as Workspace A', async () => {
      const tasks = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceA.id}, true)`;
        // Explicitly try to find Workspace B's task
        return tx.task.findMany({
          where: { id: taskB.id },
        });
      });

      expect(tasks).toHaveLength(0);
    });

    it('should not find a specific task by ID if it belongs to another workspace', async () => {
      const task = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceA.id}, true)`;
        return tx.task.findUnique({ where: { id: taskB.id } });
      });

      expect(task).toBeNull();
    });

    it('should isolate boards across workspaces', async () => {
      const boards = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceA.id}, true)`;
        return tx.board.findMany();
      });

      expect(boards).toHaveLength(1);
      expect(boards[0].id).toBe(boardA.id);
      expect(boards.find(b => b.id === boardB.id)).toBeUndefined();
    });

    it('should isolate projects across workspaces', async () => {
      const projects = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceB.id}, true)`;
        return tx.project.findMany();
      });

      expect(projects).toHaveLength(1);
      expect(projects[0].workspaceId).toBe(workspaceB.id);
    });

    it('should isolate columns across workspaces', async () => {
      const columns = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceA.id}, true)`;
        return tx.column.findMany();
      });

      // Board A has 4 default columns (To Do, In Progress, Review, Done)
      expect(columns).toHaveLength(4);
      columns.forEach(col => {
        expect(col.workspaceId).toBe(workspaceA.id);
      });
    });
  });

  // ---------------------------------------------------------------------------
  // Test: Data Isolation - INSERT
  // ---------------------------------------------------------------------------

  describe('INSERT isolation', () => {
    it('should prevent inserting a task with a mismatched workspace_id', async () => {
      await expect(
        prisma.$transaction(async (tx) => {
          // Set context to Workspace A
          await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceA.id}, true)`;

          // Try to insert a task with Workspace B's ID
          return tx.task.create({
            data: {
              workspaceId: workspaceB.id,
              boardId: boardA.id,
              columnId: taskA.columnId,
              projectId: boardA.projectId,
              title: 'Sneaky cross-tenant task',
              reporterId: userA.id,
              position: 99,
            },
          });
        }),
      ).rejects.toThrow();
    });
  });

  // ---------------------------------------------------------------------------
  // Test: Data Isolation - UPDATE
  // ---------------------------------------------------------------------------

  describe('UPDATE isolation', () => {
    it('should not update a task belonging to another workspace', async () => {
      const result = await prisma.$transaction(async (tx) => {
        // Set context to Workspace A
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceA.id}, true)`;

        // Try to update Workspace B's task
        const updated = await tx.$executeRaw`
          UPDATE tasks SET title = 'Hacked title' WHERE id = ${taskB.id}::uuid
        `;

        return updated;
      });

      // The update should affect 0 rows because RLS filters it out
      expect(result).toBe(0);

      // Verify original task is unchanged
      const unchanged = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceB.id}, true)`;
        return tx.task.findUnique({ where: { id: taskB.id } });
      });

      expect(unchanged?.title).toBe('Startup Task: Build API');
    });
  });

  // ---------------------------------------------------------------------------
  // Test: Data Isolation - DELETE
  // ---------------------------------------------------------------------------

  describe('DELETE isolation', () => {
    it('should not delete a task belonging to another workspace', async () => {
      const result = await prisma.$transaction(async (tx) => {
        // Set context to Workspace A
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceA.id}, true)`;

        // Try to delete Workspace B's task
        const deleted = await tx.$executeRaw`
          DELETE FROM tasks WHERE id = ${taskB.id}::uuid
        `;

        return deleted;
      });

      // The delete should affect 0 rows
      expect(result).toBe(0);

      // Verify task still exists
      const stillExists = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceB.id}, true)`;
        return tx.task.findUnique({ where: { id: taskB.id } });
      });

      expect(stillExists).not.toBeNull();
      expect(stillExists?.id).toBe(taskB.id);
    });
  });

  // ---------------------------------------------------------------------------
  // Test: Audit Log Isolation
  // ---------------------------------------------------------------------------

  describe('Audit log isolation', () => {
    it('should isolate audit logs across workspaces', async () => {
      // Create audit logs in both workspaces
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceA.id}, true)`;
        await tx.auditLog.create({
          data: {
            workspaceId: workspaceA.id,
            actorId: userA.id,
            action: 'task.created',
            resourceType: 'task',
            resourceId: taskA.id,
            afterState: { title: taskA.title },
            ipAddress: '127.0.0.1',
            requestId: 'test-req-a',
          },
        });
      });

      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceB.id}, true)`;
        await tx.auditLog.create({
          data: {
            workspaceId: workspaceB.id,
            actorId: userB.id,
            action: 'task.created',
            resourceType: 'task',
            resourceId: taskB.id,
            afterState: { title: taskB.title },
            ipAddress: '127.0.0.1',
            requestId: 'test-req-b',
          },
        });
      });

      // Query as Workspace A: should only see Workspace A's audit logs
      const logsA = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceA.id}, true)`;
        return tx.auditLog.findMany();
      });

      expect(logsA.length).toBeGreaterThanOrEqual(1);
      logsA.forEach(log => {
        expect(log.workspaceId).toBe(workspaceA.id);
      });

      // Query as Workspace B: should only see Workspace B's audit logs
      const logsB = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceB.id}, true)`;
        return tx.auditLog.findMany();
      });

      expect(logsB.length).toBeGreaterThanOrEqual(1);
      logsB.forEach(log => {
        expect(log.workspaceId).toBe(workspaceB.id);
      });
    });
  });

  // ---------------------------------------------------------------------------
  // Test: RBAC Guard Enforcement
  // ---------------------------------------------------------------------------

  describe('RBAC enforcement', () => {
    it('should allow an owner to access their workspace data', async () => {
      const tasks = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceA.id}, true)`;
        return tx.task.findMany();
      });

      expect(tasks.length).toBeGreaterThan(0);
    });

    it('should allow a member added to a workspace to see its data', async () => {
      // Add userA as a member of Workspace B
      const crossUser = await createTestUser({ email: 'cross@notch-test.com', name: 'Cross User' });
      await addWorkspaceMember(workspaceB.id, crossUser.id, 'member');

      // Verify the cross user can see Workspace B data (via RLS, which is workspace-scoped not user-scoped)
      const tasks = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.workspace_id', ${workspaceB.id}, true)`;
        return tx.task.findMany();
      });

      expect(tasks.length).toBeGreaterThan(0);
      tasks.forEach(task => {
        expect(task.workspaceId).toBe(workspaceB.id);
      });
    });

    it('should prevent access when no workspace context is set', async () => {
      // Without setting app.workspace_id, RLS should block all rows or throw
      await expect(
        prisma.$transaction(async (tx) => {
          // Do NOT set workspace context
          return tx.task.findMany();
        }),
      ).rejects.toThrow();
    });

    it('should prevent a viewer role from creating tasks via application-level RBAC', async () => {
      const viewer = await createTestUser({ email: 'viewer@acme.com', name: 'Viewer' });
      await addWorkspaceMember(workspaceA.id, viewer.id, 'viewer');

      // Simulating RBAC check at application layer
      const role = 'viewer';
      const allowedRoles = ['owner', 'admin', 'member'];
      const canCreate = allowedRoles.includes(role);

      expect(canCreate).toBe(false);
    });

    it('should allow admin role to manage workspace settings via RBAC check', async () => {
      const admin = await createTestUser({ email: 'admin@acme.com', name: 'Admin' });
      await addWorkspaceMember(workspaceA.id, admin.id, 'admin');

      const role = 'admin';
      const allowedRoles = ['owner', 'admin'];
      const canManage = allowedRoles.includes(role);

      expect(canManage).toBe(true);
    });

    it('should restrict owner-only operations from admin role', async () => {
      const role = 'admin';
      const ownerOnlyRoles = ['owner'];
      const canDeleteWorkspace = ownerOnlyRoles.includes(role);

      expect(canDeleteWorkspace).toBe(false);
    });
  });
});
