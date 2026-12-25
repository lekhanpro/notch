import { SwaggerModule } from '@nestjs/swagger';
import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaClient } from '../src/generated/prisma/client';
import { receives, TestServer, type Client, type Workspace } from './support';

let server: TestServer;
let a: Workspace;
let b: Workspace;
let admin: PrismaClient;
let tenantTables: string[];

beforeAll(async () => {
  server = await TestServer.start();
  a = await server.owner('Alpha');
  b = await server.owner('Beta');
  const connectionString = process.env.DATABASE_ADMIN_URL!;
  admin = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const rows = await admin.$queryRaw<{ name: string }[]>`
    SELECT table_name::text AS name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name = 'workspace_id'`;
  tenantTables = rows.map((r) => r.name);
});

afterAll(async () => {
  await admin.$disconnect();
  await server.close();
});

const count = async (workspaceId: string | null, table: string, where = 'true') => {
  const sql = `SELECT count(*)::int AS n FROM "${table}" WHERE ${where}`;
  const rows = workspaceId
    ? await server.prisma.withTenant(workspaceId, (tx) => tx.$queryRawUnsafe<{ n: number }[]>(sql))
    : await server.prisma.$queryRawUnsafe<{ n: number }[]>(sql);
  return rows[0]!.n;
};

describe('row level security', () => {
  it('protects every table that has a workspace_id', async () => {
    expect(tenantTables.length).toBeGreaterThanOrEqual(17);
    const rows = await admin.$queryRaw<{ name: string }[]>`
      SELECT relname::text AS name FROM pg_class
      WHERE relnamespace = 'public'::regnamespace AND relrowsecurity AND relforcerowsecurity`;
    const isProtected = rows.map((r) => r.name);
    expect(isProtected).toEqual(expect.arrayContaining([...tenantTables, 'workspaces']));
  });

  it('shows nothing when no workspace is set', async () => {
    for (const table of [...tenantTables, 'workspaces']) expect(await count(null, table)).toBe(0);
  });

  it('shows only rows of the current workspace, whatever the query asks for', async () => {
    for (const table of tenantTables) {
      expect(await count(a.id, table, `workspace_id <> '${a.id}'`)).toBe(0);
    }
    expect(await count(a.id, 'tasks')).toBe(1);
    expect(await count(b.id, 'tasks')).toBe(1);
    // The rows do exist: the owner role sees both workspaces.
    expect(await admin.task.count({ where: { workspaceId: { in: [a.id, b.id] } } })).toBe(2);
  });

  it('refuses to write into another workspace', async () => {
    await expect(
      server.prisma.withTenant(a.id, (tx) =>
        tx.label.create({ data: { workspaceId: b.id, name: 'x', color: '#000000' } }),
      ),
    ).rejects.toThrow(/row-level security/);
    const changed = await server.prisma.withTenant(a.id, async (tx) => ({
      updated: await tx.task.updateMany({ where: { id: b.taskId }, data: { title: 'stolen' } }),
      deleted: await tx.task.deleteMany({ where: { id: b.taskId } }),
    }));
    expect(changed).toEqual({ updated: { count: 0 }, deleted: { count: 0 } });
  });

  it('does not let a row move to another workspace', async () => {
    await expect(
      server.prisma.withTenant(a.id, (tx) =>
        tx.project.update({ where: { id: a.projectId }, data: { workspaceId: b.id } }),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it('forgets the workspace when the transaction ends', async () => {
    await server.prisma.withTenant(a.id, (tx) => tx.task.count());
    // More than the size of the connection pool, so each connection is asked.
    const counts = await Promise.all(Array.from({ length: 20 }, () => count(null, 'tasks')));
    expect(new Set(counts)).toEqual(new Set([0]));
  });

  it('keeps parallel transactions of different workspaces apart', async () => {
    const ids = Array.from({ length: 40 }, (_, i) => (i % 2 ? a.id : b.id));
    const seen = await Promise.all(
      ids.map((id) => server.prisma.withTenant(id, (tx) => tx.task.findMany())),
    );
    seen.forEach((tasks, i) => expect(tasks.map((t) => t.workspaceId)).toEqual([ids[i]]));
  });

  it('has foreign keys that cannot point into another workspace', async () => {
    // Even as the owner role, which the policies would not stop.
    await expect(
      admin.comment.create({
        data: { workspaceId: a.id, taskId: b.taskId, authorId: a.owner.id, content: 'x' },
      }),
    ).rejects.toThrow(/[Ff]oreign key/);
  });

  it('makes the audit log append-only', async () => {
    expect(await count(a.id, 'audit_logs')).toBeGreaterThan(0);
    for (const sql of ['DELETE FROM audit_logs', "UPDATE audit_logs SET action = 'x'"]) {
      await expect(
        server.prisma.withTenant(a.id, (tx) => tx.$executeRawUnsafe(sql)),
      ).rejects.toThrow(/permission denied/);
    }
  });
});

describe('startup', () => {
  it('refuses a database role that row level security does not bind', async () => {
    vi.resetModules();
    const appUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = process.env.DATABASE_ADMIN_URL;
    try {
      const { PrismaService } = await import('../src/common/prisma/prisma.service.js');
      const service = new PrismaService();
      await expect(service.onModuleInit()).rejects.toThrow(/exempt from row level security/);
      await service.$disconnect();
    } finally {
      process.env.DATABASE_URL = appUrl;
    }
  });
});

describe('HTTP API', () => {
  /** Every workspace route the application has, with real ids of workspace b filled in. */
  function workspaceRoutes(): Array<{ method: string; path: string }> {
    const { paths } = SwaggerModule.createDocument(server.app, {
      openapi: '3.0.0',
      info: { title: '', version: '' },
    });
    const ids: Record<string, string> = {
      workspaceId: b.id,
      projectId: b.projectId,
      boardId: b.boardId,
      columnId: b.columnIds[0]!,
      taskId: b.taskId,
    };
    return Object.entries(paths)
      .filter(([path]) => path.includes('{workspaceId}'))
      .flatMap(([path, operations]) =>
        Object.keys(operations).map((method) => ({
          method: method.toUpperCase(),
          path: path
            .replace('/api', '')
            .replace(/\{(\w+)\}/g, (_, name: string) => ids[name] ?? randomUUID()),
        })),
      );
  }

  it('answers every workspace route with 404 for a member of another workspace', async () => {
    const routes = workspaceRoutes();
    expect(routes.length).toBeGreaterThan(40);
    for (const { method, path } of routes) {
      const { status } = await a.owner.send(method, path);
      expect({ method, path, status }).toEqual({ method, path, status: 404 });
    }
  });

  it('answers every workspace route with 401 without a session', async () => {
    const visitor = server.visitor();
    for (const { method, path } of workspaceRoutes()) {
      const { status } = await visitor.send(method, path);
      expect({ method, path, status }).toEqual({ method, path, status: 401 });
    }
  });

  it('does not find ids of another workspace under your own', async () => {
    const { owner, path } = a;
    const replies = [
      await owner.get(`${path}/boards/${b.boardId}`),
      await owner.patch(`${path}/boards/${b.boardId}`, { name: 'x' }),
      await owner.delete(`${path}/boards/${b.boardId}`),
      await owner.post(`${path}/boards`, { projectId: b.projectId, name: 'x' }),
      await owner.post(`${path}/boards/${b.boardId}/columns`, { name: 'x' }),
      await owner.delete(`${path}/boards/${b.boardId}/columns/${b.columnIds[0]}`),
      await owner.patch(`${path}/projects/${b.projectId}`, { name: 'x' }),
      await owner.get(`${path}/tasks/${b.taskId}`),
      await owner.patch(`${path}/tasks/${b.taskId}`, { title: 'x' }),
      await owner.delete(`${path}/tasks/${b.taskId}`),
      await owner.post(`${path}/tasks`, { columnId: b.columnIds[0], title: 'x' }),
      await owner.post(`${path}/tasks/${a.taskId}/move`, { columnId: b.columnIds[0], position: 0 }),
      await owner.post(`${path}/tasks/${b.taskId}/subtasks`, { title: 'x' }),
      await owner.post(`${path}/tasks/bulk-update`, {
        action: 'priority',
        taskIds: [a.taskId, b.taskId],
        payload: { priority: 'low' },
      }),
      await owner.post(`${path}/comments`, { taskId: b.taskId, content: 'x' }),
    ];
    expect(replies.map((r) => r.status)).toEqual(replies.map(() => 404));
  });

  it('does not attach people or labels of another workspace to a task', async () => {
    const label = await b.owner.post(`${b.path}/labels`, { name: 'secret', color: '#ff0000' });
    const task = `${a.path}/tasks/${a.taskId}`;
    const replies = [
      await a.owner.patch(task, { assigneeId: b.owner.id }),
      await a.owner.post(`${task}/assign`, { assigneeId: b.owner.id }),
      await a.owner.post(`${task}/subtasks`, { title: 'x', assigneeId: b.owner.id }),
      await a.owner.patch(task, { labelIds: [label.body.data.id] }),
      await a.owner.post(`${a.path}/tasks/bulk-update`, {
        action: 'assign',
        taskIds: [a.taskId],
        payload: { assigneeId: b.owner.id },
      }),
    ];
    expect(replies.map((r) => r.status)).toEqual([400, 400, 400, 400, 400]);
  });
});

describe('sockets', () => {
  const join = async (client: Client, workspaceId: string, boardId: string) => {
    const socket = await client.socket();
    const reply = (await socket.emitWithAck('board:join', { workspaceId, boardId })) as {
      ok: boolean;
    };
    return { socket, ok: reply.ok };
  };

  it('disconnects visitors without a session and refuses other origins', async () => {
    expect((await server.visitor().socket()).connected).toBe(false);
    expect((await a.owner.socket('https://evil.example')).connected).toBe(false);
  });

  it('refuses boards of other workspaces and delivers none of their events', async () => {
    const own = await join(a.owner, a.id, a.boardId);
    const foreign = await join(a.owner, b.id, b.boardId);
    const mixed = await join(a.owner, a.id, b.boardId);
    expect([own.ok, foreign.ok, mixed.ok]).toEqual([true, false, false]);

    const arrivals = [own, foreign, mixed].map(({ socket }) => receives(socket, 'board:changed'));
    await b.owner.patch(`${b.path}/tasks/${b.taskId}`, { priority: 'high' });
    expect(await Promise.all(arrivals)).toEqual([false, false, false]);

    const ownEvent = receives(own.socket, 'board:changed');
    await a.owner.patch(`${a.path}/tasks/${a.taskId}`, { priority: 'high' });
    expect(await ownEvent).toBe(true);
    for (const { socket } of [own, foreign, mixed]) socket.disconnect();
  });

  it('cuts off a member who is removed', async () => {
    const member = await server.join(a, 'member');
    const { socket, ok } = await join(member, a.id, a.boardId);
    expect(ok).toBe(true);
    const members = (await a.owner.get(`${a.path}/members`)).body.data as Array<{
      id: string;
      userId: string;
    }>;
    const gone = receives(socket, 'disconnect', 2000);
    const { id } = members.find((m) => m.userId === member.id)!;
    expect((await a.owner.delete(`${a.path}/members/${id}`)).status).toBe(204);
    expect(await gone).toBe(true);
    expect((await join(member, a.id, a.boardId)).ok).toBe(false);
    expect((await member.get(`${a.path}/projects`)).status).toBe(404);
  });
});
