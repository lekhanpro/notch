import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { io, type Socket } from 'socket.io-client';
import { vi } from 'vitest';
import { createApp } from '../src/app';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { MailService } from '../src/modules/mail/mail.service';

export const ORIGIN = 'http://localhost:3000';
export const PASSWORD = 'correct horse battery';

export interface Reply {
  status: number;
  // Tests read many shapes; the assertions are the type check.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

/** The running application plus everything tests need to act as its users. */
export class TestServer {
  readonly mails: Array<{ to: string; text: string }> = [];

  private constructor(
    readonly app: NestExpressApplication,
    readonly url: string,
    readonly close: () => Promise<void>,
  ) {}

  static async start(): Promise<TestServer> {
    const { app, close } = await createApp();
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as AddressInfo;
    const server = new TestServer(app, `http://127.0.0.1:${port}`, close);
    vi.spyOn(app.get(MailService), 'send').mockImplementation((to, _, text) => {
      server.mails.push({ to, text });
      return Promise.resolve();
    });
    return server;
  }

  get prisma(): PrismaService {
    return this.app.get(PrismaService);
  }

  visitor(): Client {
    return new Client(this.url);
  }

  /** Registers an account with a verified address and signs in. */
  async user(name: string): Promise<Client> {
    const client = this.visitor();
    client.email = `${name}-${randomUUID()}@example.com`.toLowerCase();
    const body = { name, email: client.email, password: PASSWORD };
    const reply = await client.post('/auth/register', body);
    if (reply.status !== 201) throw new Error(JSON.stringify(reply.body));
    client.id = reply.body.data.id as string;
    await this.prisma.user.update({ where: { id: client.id }, data: { emailVerified: true } });
    return client;
  }

  /** A user who owns a workspace with one project, one board and one task. */
  async owner(name: string, plan = 'pro'): Promise<Workspace> {
    const owner = await this.user(name);
    const slug = `${name}-${randomUUID().slice(0, 8)}`.toLowerCase();
    const id = (await owner.post('/workspaces', { name, slug })).body.data.id as string;
    await this.prisma.withTenant(id, (tx) =>
      tx.workspace.update({ where: { id }, data: { plan } }),
    );
    const path = `/workspaces/${id}`;
    const project = (await owner.post(`${path}/projects`, { name: `${name} project` })).body.data;
    const boardId = (
      await owner.post(`${path}/boards`, { projectId: project.id, name: `${name} board` })
    ).body.data.id as string;
    const columns = (await owner.get(`${path}/boards/${boardId}`)).body.data.columns as Array<{
      id: string;
      name: string;
    }>;
    const task = (
      await owner.post(`${path}/tasks`, { columnId: columns[0]!.id, title: `${name} secret task` })
    ).body.data;
    return {
      id,
      path,
      owner,
      projectId: project.id as string,
      boardId,
      columnIds: columns.map((c) => c.id),
      taskId: task.id as string,
    };
  }

  /** Brings a new user into the workspace through a real invite. */
  async join(workspace: Workspace, role: 'admin' | 'member' | 'guest'): Promise<Client> {
    const user = await this.user(role);
    const invite = await workspace.owner.post(`${workspace.path}/invites`, {
      email: user.email,
      role,
    });
    const reply = await user.post(`/invites/${invite.body.data.id}/accept`);
    if (reply.status !== 200) throw new Error(JSON.stringify(reply.body));
    return user;
  }
}

export interface Workspace {
  id: string;
  path: string;
  owner: Client;
  projectId: string;
  boardId: string;
  columnIds: string[];
  taskId: string;
}

/** One browser: keeps its cookie between requests. */
export class Client {
  id = '';
  email = '';
  cookie = '';

  constructor(private readonly url: string) {}

  get = (path: string) => this.send('GET', path);
  post = (path: string, body?: unknown) => this.send('POST', path, body);
  patch = (path: string, body?: unknown) => this.send('PATCH', path, body);
  delete = (path: string) => this.send('DELETE', path);

  async send(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Reply> {
    const response = await fetch(`${this.url}/api${path}`, {
      method,
      redirect: 'manual',
      headers: {
        cookie: this.cookie,
        origin: ORIGIN,
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...headers,
      },
      body: typeof body === 'string' ? body : body === undefined ? undefined : JSON.stringify(body),
    });
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    if (cookie) this.cookie = cookie;
    const isJson = response.headers.get('content-type')?.includes('json');
    return { status: response.status, body: isJson ? await response.json() : undefined };
  }

  /** Opens a socket. Resolves once the server accepted or refused it. */
  async socket(origin = ORIGIN): Promise<Socket> {
    const socket = io(`${this.url}/ws`, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      extraHeaders: { cookie: this.cookie, origin },
    });
    await new Promise<void>((resolve) => {
      socket.once('ready', resolve);
      socket.once('disconnect', () => resolve());
      socket.once('connect_error', () => resolve());
    });
    return socket;
  }
}

/** Whether the event arrives within a short time. */
export function receives(socket: Socket, event: string, ms = 400): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    socket.once(event, () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}
