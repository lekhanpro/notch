import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { receives, TestServer, type Workspace } from './support';

let server: TestServer;
let ws: Workspace;
let newTask: (column: number, title: string) => Promise<string>;
let column: (index: number) => Promise<string[]>;

beforeAll(async () => {
  server = await TestServer.start();
});
afterAll(() => server.close());

async function setUp(plan?: string) {
  ws = await server.owner('Board', plan);
  await ws.owner.delete(`${ws.path}/tasks/${ws.taskId}`);
  newTask = async (index, title) =>
    (await ws.owner.post(`${ws.path}/tasks`, { columnId: ws.columnIds[index], title })).body.data
      ?.id as string;
  column = async (index) => {
    const board = (await ws.owner.get(`${ws.path}/boards/${ws.boardId}`)).body.data;
    return (board.columns[index].tasks as { title: string }[]).map((t) => t.title);
  };
}

describe('moving tasks', () => {
  beforeAll(() => setUp());
  const move = (id: string, to: number, position: number) =>
    ws.owner.post(`${ws.path}/tasks/${id}/move`, { columnId: ws.columnIds[to], position });

  it('puts a task exactly at the index, also once the gaps are used up', async () => {
    for (const title of ['a', 'b', 'c']) await newTask(0, title);
    const x = await newTask(1, 'x');
    expect((await move(x, 0, 1)).status).toBe(200);
    expect(await column(0)).toEqual(['a', 'x', 'b', 'c']);
    await move(x, 0, 3);
    expect(await column(0)).toEqual(['a', 'b', 'c', 'x']);
    await move(x, 0, 0);
    expect(await column(0)).toEqual(['x', 'a', 'b', 'c']);

    // Halving a gap of 1000 runs out after ten inserts at the same place.
    const expected = await column(0);
    for (let i = 0; i < 15; i++) {
      const id = await newTask(1, `n${i}`);
      await move(id, 0, 1);
      expected.splice(1, 0, `n${i}`);
    }
    expect(await column(0)).toEqual(expected);
  });

  it('sets the status of the column and records when a task was done', async () => {
    const id = await newTask(0, 'finish me');
    expect((await move(id, 3, 0)).body.data.status).toBe('done');
    const overview = (await ws.owner.get(`${ws.path}/overview`)).body.data;
    expect(overview.counts.completedThisWeek).toBe(1);
    expect((await move(id, 1, 0)).body.data.status).toBe('in_progress');
    const after = (await ws.owner.get(`${ws.path}/overview`)).body.data;
    expect(after.counts.completedThisWeek).toBe(0);
  });

  it('does not move tasks to another board', async () => {
    const other = await ws.owner.post(`${ws.path}/boards`, {
      projectId: ws.projectId,
      name: 'Other',
    });
    const board = await ws.owner.get(`${ws.path}/boards/${other.body.data.id}`);
    const id = await newTask(0, 'stay');
    const reply = await ws.owner.post(`${ws.path}/tasks/${id}/move`, {
      columnId: board.body.data.columns[0].id,
      position: 0,
    });
    expect(reply.body.error.code).toBe('OTHER_BOARD');
  });

  it('holds the WIP limit under parallel requests and ignores deleted tasks', async () => {
    const target = `${ws.path}/boards/${ws.boardId}/columns/${ws.columnIds[2]}`;
    await ws.owner.patch(target, { wipLimit: 2 });
    const ids = await Promise.all(['p', 'q', 'r', 's'].map((title) => newTask(2, title)));
    const created = ids.filter(Boolean);
    expect(created).toHaveLength(2);
    await ws.owner.delete(`${ws.path}/tasks/${created[0]}`);
    expect(await newTask(2, 't')).toBeTruthy();
  });
});

describe('boards and columns', () => {
  beforeAll(() => setUp());

  it('reorders columns only when all of them are listed once', async () => {
    const reorder = (columnIds: string[]) =>
      ws.owner.post(`${ws.path}/boards/${ws.boardId}/columns/reorder`, { columnIds });
    const [a, b, c, d] = ws.columnIds as [string, string, string, string];
    expect((await reorder([a, b, c])).status).toBe(400);
    expect((await reorder([a, a, b, c])).status).toBe(400);
    expect((await reorder([d, c, b, a])).status).toBe(204);
    const board = (await ws.owner.get(`${ws.path}/boards/${ws.boardId}`)).body.data;
    expect((board.columns as { id: string }[]).map((x) => x.id)).toEqual([d, c, b, a]);
  });

  it('deletes only empty columns', async () => {
    const url = `${ws.path}/boards/${ws.boardId}/columns/${ws.columnIds[1]}`;
    const id = await newTask(1, 'in the way');
    expect((await ws.owner.delete(url)).body.error.code).toBe('COLUMN_HAS_TASKS');
    await ws.owner.delete(`${ws.path}/tasks/${id}`);
    expect((await ws.owner.delete(url)).status).toBe(204);
  });

  it('hides the tasks of a deleted project everywhere', async () => {
    const id = await newTask(0, 'zebra crossing');
    expect((await ws.owner.delete(`${ws.path}/projects/${ws.projectId}`)).status).toBe(204);
    expect((await ws.owner.get(`${ws.path}/tasks/${id}`)).status).toBe(404);
    expect((await ws.owner.get(`${ws.path}/tasks`)).body.data).toEqual([]);
    expect((await ws.owner.get(`${ws.path}/ai/search?q=zebra`)).body.data).toEqual([]);
  });
});

describe('plan limits', () => {
  it('stops at the project limit, also for parallel requests', async () => {
    await setUp('free'); // three projects, one of which exists
    const statuses = await Promise.all(
      Array.from({ length: 5 }, (_, i) => ws.owner.post(`${ws.path}/projects`, { name: `p${i}` })),
    );
    expect(statuses.map((r) => r.status).sort()).toEqual([201, 201, 403, 403, 403]);
  });

  it('counts open invites as seats and keeps guests to paid plans', async () => {
    const invite = (n: number, role = 'member') =>
      ws.owner.post(`${ws.path}/invites`, { email: `seat${n}@example.com`, role });
    expect((await invite(0, 'guest')).body.error.code).toBe('PLAN_LIMIT');
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await invite(i)).status);
    expect(statuses).toEqual([201, 201, 201, 201, 403]); // five seats, one is the owner's
  });

  it('keeps the audit log to paid plans', async () => {
    expect((await ws.owner.get(`${ws.path}/audit`)).status).toBe(403);
  });
});

describe('comments and notifications', () => {
  it('notifies the people involved, live and in the list, but not the author', async () => {
    await setUp();
    const member = await server.join(ws, 'member');
    const socket = await member.socket();
    const live = receives(socket, 'notification:new', 2000);
    const task = (
      await ws.owner.post(`${ws.path}/tasks`, {
        columnId: ws.columnIds[0],
        title: 'Shared',
        assigneeId: member.id,
      })
    ).body.data;
    expect(await live).toBe(true);
    socket.disconnect();
    await ws.owner.post(`${ws.path}/comments`, { taskId: task.id, content: 'Any news?' });

    const list = `${ws.path}/notifications`;
    const { body } = await member.get(list);
    expect((body.data as { type: string }[]).map((n) => n.type)).toEqual([
      'task_commented',
      'task_assigned',
    ]);
    expect(body.data[0]).toMatchObject({ boardId: ws.boardId, readAt: null });
    expect((await ws.owner.get(list)).body.data).toEqual([]);

    // Someone else's notification cannot be marked as read.
    await ws.owner.patch(`${list}/${body.data[0].id}/read`);
    expect((await member.get(`${list}/unread-count`)).body.data.count).toBe(2);
    await member.patch(`${list}/${body.data[0].id}/read`);
    expect((await member.get(`${list}/unread-count`)).body.data.count).toBe(1);
    await member.patch(`${list}/read-all`);
    expect((await member.get(`${list}/unread-count`)).body.data.count).toBe(0);
  });

  it('lets authors edit and delete their comments, and admins delete any', async () => {
    await setUp();
    const taskId = await newTask(0, 'Talk');
    const member = await server.join(ws, 'member');
    const guest = await server.join(ws, 'guest');
    const comment = async () =>
      `${ws.path}/comments/${
        (await member.post(`${ws.path}/comments`, { taskId, content: 'hi' })).body.data.id
      }`;
    const first = await comment();
    expect((await guest.patch(first, { content: 'x' })).status).toBe(403);
    expect((await guest.delete(first)).status).toBe(403);
    expect((await ws.owner.patch(first, { content: 'x' })).status).toBe(403);
    expect((await member.patch(first, { content: 'edited' })).status).toBe(200);
    expect((await member.delete(first)).status).toBe(204);
    expect((await ws.owner.delete(await comment())).status).toBe(204);
    expect((await ws.owner.get(`${ws.path}/tasks/${taskId}`)).body.data.comments).toEqual([]);
  });
});
