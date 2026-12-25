import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as oauth from '../src/modules/auth/oauth';
import { AuthService } from '../src/modules/auth/auth.service';
import { PASSWORD, TestServer, type Client, type Workspace } from './support';

let server: TestServer;

beforeAll(async () => {
  server = await TestServer.start();
});
afterAll(() => server.close());

const linkFor = (email: string) =>
  server.mails.findLast((m) => m.to === email)?.text.match(/magic-link#(\S+)/)?.[1];

describe('password sign-in', () => {
  it('starts a session under a new id and ends it on sign-out', async () => {
    const user = await server.user('Ann');
    const client = server.visitor();
    client.cookie = user.cookie;
    const before = client.cookie;
    const login = await client.post('/auth/login', {
      email: user.email.toUpperCase(),
      password: PASSWORD,
    });
    expect(login.status).toBe(200);
    expect(login.body.data).toMatchObject({ email: user.email, workspaces: [] });
    expect(client.cookie).not.toBe(before);

    const kept = client.cookie;
    expect((await client.post('/auth/logout')).status).toBe(204);
    client.cookie = kept;
    expect((await client.get('/auth/session')).status).toBe(401);
  });

  it('gives the same answer for a wrong password and an unknown account', async () => {
    const { email } = await server.user('Ben');
    const wrong = await server.visitor().post('/auth/login', { email, password: 'wrong' });
    const unknown = await server
      .visitor()
      .post('/auth/login', { email: 'nobody@example.com', password: 'wrong' });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body.error).toEqual(unknown.body.error);
  });

  it('never returns password hashes', async () => {
    const user = await server.user('Cat');
    expect(JSON.stringify((await user.get('/auth/session')).body)).not.toMatch(/hash|\$2/i);
  });

  it('validates input', async () => {
    const reply = await server.visitor().post('/auth/register', { email: 'x', password: 'short' });
    expect(reply.status).toBe(400);
    expect(reply.body.error.code).toBe('VALIDATION_ERROR');
    expect((await server.visitor().post('/auth/login', '{broken')).status).toBe(400);
  });
});

describe('cross-site requests', () => {
  it('refuses writes from another origin even with a valid cookie', async () => {
    const user = await server.user('Dan');
    const body = { name: 'Forged', slug: `forged-${randomUUID().slice(0, 8)}` };
    const headers = { origin: 'https://evil.example' };
    expect((await user.send('POST', '/workspaces', body, headers)).status).toBe(403);
    expect((await user.send('POST', '/workspaces', body)).status).toBe(201);
  });
});

describe('magic links', () => {
  it('signs in once', async () => {
    const { email } = await server.user('Eve');
    expect((await server.visitor().post('/auth/magic-link', { email })).status).toBe(204);
    const token = linkFor(email);
    const verify = () => server.visitor().post('/auth/magic-link/verify', { token });
    // In parallel: exactly one may win.
    const statuses = (await Promise.all([verify(), verify(), verify()])).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 400, 400]);
  });

  it('refuses an expired link and does not store tokens', async () => {
    const { email } = await server.user('Fay');
    await server.visitor().post('/auth/magic-link', { email });
    const token = linkFor(email)!;
    const rows = await server.prisma.magicLinkToken.findMany({ where: { email } });
    expect(JSON.stringify(rows)).not.toContain(token);
    await server.prisma.magicLinkToken.updateMany({
      where: { email },
      data: { expiresAt: new Date(0) },
    });
    expect((await server.visitor().post('/auth/magic-link/verify', { token })).status).toBe(400);
  });

  it('takes an unverified account away from whoever registered it first', async () => {
    const email = `victim-${randomUUID()}@example.com`;
    const squatter = server.visitor();
    await squatter.post('/auth/register', { name: 'Squatter', email, password: PASSWORD });
    expect((await squatter.get('/auth/session')).status).toBe(200);

    const victim = server.visitor();
    await victim.post('/auth/magic-link', { email });
    await victim.post('/auth/magic-link/verify', { token: linkFor(email) });
    expect((await victim.get('/auth/session')).status).toBe(200);

    expect((await squatter.get('/auth/session')).status).toBe(401);
    const again = await server.visitor().post('/auth/login', { email, password: PASSWORD });
    expect(again.status).toBe(401);
  });
});

describe('OAuth', () => {
  it('refuses a callback without the state of this browser', async () => {
    const fetchProfile = vi.spyOn(oauth, 'fetchProfile');
    const reply = await server.visitor().get('/auth/github/callback?code=x&state=forged');
    expect(reply.status).toBe(302);
    expect(fetchProfile).not.toHaveBeenCalled();
  });

  it('links a provider to the account with the same verified address', async () => {
    const user = await server.user('Gus');
    const profile = {
      provider: 'github' as const,
      providerAccountId: randomUUID(),
      email: user.email.toUpperCase(),
      name: 'Gus',
      avatarUrl: null,
    };
    const auth = server.app.get(AuthService);
    expect((await auth.loginWithOAuth(profile)).id).toBe(user.id);
    // Later sign-ins go by the provider's account id, not by the address.
    const renamed = { ...profile, email: 'other@example.com' };
    expect((await auth.loginWithOAuth(renamed)).id).toBe(user.id);
    // The user had verified their address, so their password still works.
    const login = { email: user.email, password: PASSWORD };
    expect((await server.visitor().post('/auth/login', login)).status).toBe(200);
  });
});

describe('invites', () => {
  it('can only be accepted by the invited, verified address', async () => {
    const workspace = await server.owner('Inviter');
    const invited = await server.user('Invited');
    const other = await server.user('Other');
    const invite = await workspace.owner.post(`${workspace.path}/invites`, {
      email: invited.email,
      role: 'member',
    });
    const accept = (client: Client) => client.post(`/invites/${invite.body.data.id}/accept`);

    expect((await other.get('/invites')).body.data).toEqual([]);
    expect((await accept(other)).status).toBe(404);

    const setVerified = (emailVerified: boolean) =>
      server.prisma.user.update({ where: { id: invited.id }, data: { emailVerified } });
    await setVerified(false);
    expect((await invited.get('/invites')).body.data).toEqual([]);
    expect((await accept(invited)).status).toBe(404);

    await setVerified(true);
    expect((await invited.get('/invites')).body.data).toMatchObject([
      { role: 'member', workspace: { name: 'Inviter' } },
    ]);
    expect((await accept(invited)).status).toBe(200);
    expect((await accept(invited)).status).toBe(404);
    expect((await invited.get(`${workspace.path}/projects`)).status).toBe(200);
  });
});

describe('roles', () => {
  let ws: Workspace;
  let clients: Record<'owner' | 'admin' | 'member' | 'guest', Client>;
  let memberIds: Record<string, string>;

  beforeAll(async () => {
    ws = await server.owner('Roles');
    clients = {
      owner: ws.owner,
      admin: await server.join(ws, 'admin'),
      member: await server.join(ws, 'member'),
      guest: await server.join(ws, 'guest'),
    };
    const members = (await ws.owner.get(`${ws.path}/members`)).body.data as Array<{
      id: string;
      userId: string;
    }>;
    memberIds = Object.fromEntries(
      Object.entries(clients).map(([role, c]) => [
        role,
        members.find((m) => m.userId === c.id)!.id,
      ]),
    );
  });

  it.each([
    // method, path, body, allowed roles
    ['GET', '/projects', undefined, ['owner', 'admin', 'member', 'guest']],
    ['POST', '/projects', { name: '' }, ['owner', 'admin', 'member']],
    ['POST', '/tasks', {}, ['owner', 'admin', 'member']],
    ['POST', '/comments', {}, ['owner', 'admin', 'member', 'guest']],
    ['GET', '/ai/search', undefined, ['owner', 'admin', 'member']],
    ['GET', '/members', undefined, ['owner', 'admin', 'member']],
    ['POST', '/invites', {}, ['owner', 'admin']],
    ['GET', '/audit', undefined, ['owner', 'admin']],
    ['PATCH', '', { name: '' }, ['owner', 'admin']],
    ['GET', '/billing', undefined, ['owner']],
    ['POST', '/billing/checkout', {}, ['owner']],
  ])('%s %s with %o is open to %o', async (method, path, body, allowed) => {
    // Bodies are invalid on purpose: 400 proves the guard let the request through.
    const open = [];
    for (const [role, client] of Object.entries(clients)) {
      const { status } = await client.send(method, ws.path + path, body);
      if (status !== 403) open.push(role);
    }
    expect(open).toEqual(allowed);
  });

  it('does not let an admin create, change or remove owners', async () => {
    const { admin } = clients;
    const at = (role: string) => `${ws.path}/members/${memberIds[role]}`;
    expect((await admin.patch(at('admin'), { role: 'owner' })).status).toBe(403);
    expect((await admin.patch(at('member'), { role: 'owner' })).status).toBe(403);
    expect((await admin.patch(at('owner'), { role: 'guest' })).status).toBe(403);
    expect((await admin.delete(at('owner'))).status).toBe(403);
    expect((await admin.delete(ws.path)).status).toBe(403);
    const invite = { email: 'x@example.com', role: 'owner' };
    expect((await admin.post(`${ws.path}/invites`, invite)).status).toBe(400);
  });

  it('always keeps one owner, even when two owners leave at once', async () => {
    const { owner, admin } = clients;
    const at = (role: string) => `${ws.path}/members/${memberIds[role]}`;
    expect((await owner.patch(at('owner'), { role: 'admin' })).body.error.code).toBe('LAST_OWNER');
    await owner.patch(at('admin'), { role: 'owner' });
    await Promise.all([
      owner.patch(at('owner'), { role: 'admin' }),
      admin.patch(at('admin'), { role: 'admin' }),
    ]);
    const owners = await server.prisma.withTenant(ws.id, (tx) =>
      tx.workspaceMember.count({ where: { workspaceId: ws.id, role: 'owner' } }),
    );
    expect(owners).toBe(1);
  });
});
