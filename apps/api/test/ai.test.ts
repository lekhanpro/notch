import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TestServer as TestServerType, Workspace } from './support';

const DIMENSIONS = 1536;

/** Words that share a slot count as similar, so "car" finds "automobile". */
const SLOTS: Record<string, number> = { car: 1, automobile: 1, banana: 2, fruit: 2 };

function embed(text: string): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);
  vector[0] = 0.01;
  for (const word of text.toLowerCase().split(/\W+/)) {
    const slot = SLOTS[word];
    if (slot) vector[slot] = 1;
  }
  return vector;
}

// A stand-in for the OpenAI API, which records what it is asked.
const prompts: string[] = [];
let failing = false;
let openai: Server;
let server: TestServerType;
let a: Workspace;
let b: Workspace;

beforeAll(async () => {
  openai = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
    req.on('end', () => {
      const body = JSON.parse(raw) as { input?: string[]; messages?: { content: string }[] };
      if (failing) {
        res.writeHead(500).end();
        return;
      }
      res.setHeader('content-type', 'application/json');
      if (req.url === '/embeddings') {
        const data = body.input!.map((text, index) => ({ index, embedding: embed(text) }));
        res.end(JSON.stringify({ data: data.reverse() }));
        return;
      }
      prompts.push(body.messages!.map((m) => m.content).join('\n'));
      const content = prompts.at(-1)!.includes('JSON only')
        ? '{"tasks":[{"title":"First step","priority":"high"},{"title":"Second","priority":"?"}]}'
        : 'An answer [1]';
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  });
  await new Promise<void>((resolve) => openai.listen(0, '127.0.0.1', resolve));
  const { port } = openai.address() as AddressInfo;
  Object.assign(process.env, {
    OPENAI_API_KEY: 'dummy',
    OPENAI_CHAT_MODEL: 'dummy',
    OPENAI_BASE_URL: `http://127.0.0.1:${port}`,
  });
  vi.resetModules(); // the configuration is read when modules load
  const { TestServer } = await import('./support.js');
  server = await TestServer.start();
  a = await server.owner('Alpha');
  b = await server.owner('Beta');
});

afterAll(async () => {
  await server.close();
  openai.close();
});

beforeEach(() => {
  failing = false;
  prompts.length = 0;
});

const addTask = async (ws: Workspace, title: string) =>
  (await ws.owner.post(`${ws.path}/tasks`, { columnId: ws.columnIds[0], title })).body.data
    .id as string;

const search = async (ws: Workspace, q: string) =>
  (
    (await ws.owner.get(`${ws.path}/ai/search?q=${encodeURIComponent(q)}`)).body.data as Array<{
      content: string;
    }>
  ).map((hit) => hit.content);

const embedded = (ws: Workspace) =>
  vi.waitFor(async () => {
    const [row] = await server.prisma.withTenant(
      ws.id,
      (tx) => tx.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM document_chunks WHERE embedding IS NULL`,
    );
    expect(row!.n).toBe(0);
  });

describe('search', () => {
  it('finds by keyword and by meaning, only in the own workspace', async () => {
    await addTask(a, 'Repair the automobile');
    await addTask(b, 'Sell the automobile, code word swordfish');
    await Promise.all([embedded(a), embedded(b)]);

    expect((await search(a, 'automobile'))[0]).toBe('Repair the automobile');
    expect((await search(a, 'car'))[0]).toBe('Repair the automobile'); // no shared word
    for (const query of ['swordfish', 'automobile', 'Beta secret task']) {
      expect((await search(a, query)).join()).not.toMatch(/swordfish|Beta/);
    }
  });

  it('follows edits, comments and deletions', async () => {
    const id = await addTask(a, 'Peel the banana');
    const comment = await a.owner.post(`${a.path}/comments`, {
      taskId: id,
      content: 'Overripe already',
    });
    expect(await search(a, 'overripe')).toContain('Overripe already');
    await a.owner.patch(`${a.path}/tasks/${id}`, { title: 'Peel the kiwi' });
    expect(await search(a, 'kiwi')).toContain('Peel the kiwi');
    await a.owner.delete(`${a.path}/comments/${comment.body.data.id}`);
    expect(await search(a, 'overripe')).not.toContain('Overripe already');
    await a.owner.delete(`${a.path}/tasks/${id}`);
    expect(await search(a, 'kiwi')).not.toContain('Peel the kiwi');
  });

  it('keeps working by keyword while the provider is down, and catches up later', async () => {
    failing = true;
    await addTask(a, 'Water the ficus');
    expect(await search(a, 'ficus')).toContain('Water the ficus');
    failing = false;
    await addTask(a, 'Another change');
    await embedded(a);
  });

  it('treats the query as text, not as syntax', async () => {
    for (const query of ["'; DROP TABLE tasks; --", '& | ! ( ) :*', '%', '\\']) {
      const reply = await a.owner.get(`${a.path}/ai/search?q=${encodeURIComponent(query)}`);
      expect(reply.status).toBe(200);
    }
  });
});

describe('ask', () => {
  it('sends only sources of the own workspace to the model', async () => {
    const reply = await a.owner.post(`${a.path}/ai/ask`, { query: 'What about the automobile?' });
    expect(reply.body.data.answer).toBe('An answer [1]');
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain('Repair the automobile');
    expect(prompts[0]).not.toMatch(/swordfish|Beta/);
  });

  it('does not accept a project of another workspace as a way in', async () => {
    const reply = await a.owner.post(`${a.path}/ai/ask`, {
      query: 'automobile',
      projectId: b.projectId,
    });
    expect(reply.body.data).toEqual({ answer: null, sources: [] });
  });

  it('stops at the monthly limit of the plan', async () => {
    const free = await server.owner('Free', 'free');
    await server.prisma.withTenant(free.id, (tx) =>
      tx.auditLog.createMany({
        data: Array.from({ length: 49 }, () => ({
          workspaceId: free.id,
          userId: free.owner.id,
          action: 'queried',
          entityType: 'ai',
          entityId: free.id,
        })),
      }),
    );
    const ask = () => free.owner.post(`${free.path}/ai/ask`, { query: 'task' });
    const statuses = (await Promise.all([ask(), ask(), ask()])).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 403, 403]);
  });
});

describe('suggestions', () => {
  it('returns validated tasks and creates none', async () => {
    const count = async () => (await a.owner.get(`${a.path}/tasks`)).body.meta.total as number;
    const before = await count();
    const reply = await a.owner.post(`${a.path}/ai/generate-tasks`, {
      goal: 'Ship it',
      projectId: a.projectId,
    });
    expect(reply.body.data.tasks).toEqual([
      { title: 'First step', priority: 'high' },
      { title: 'Second', priority: 'medium' },
    ]);
    expect(await count()).toBe(before);
  });

  it('finds near duplicates within the workspace', async () => {
    const id = await addTask(a, 'Eat a banana');
    await addTask(a, 'Eat some fruit');
    await embedded(a);
    const hits = (await a.owner.get(`${a.path}/ai/duplicates/${id}`)).body.data as Array<{
      title: string;
    }>;
    expect(hits.map((h) => h.title)).toEqual(['Eat some fruit']);
  });
});
