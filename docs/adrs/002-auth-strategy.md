# ADR-002: Authentication via Cookie Sessions with CSRF Protection

## Status

Accepted

> **What was built.** This record predates the code, and its samples are design sketches. Implemented with an `Origin` check instead of CSRF tokens, `SameSite=Lax`, and a session version per user for revocation.
> See [architecture.md](../architecture.md) for the current state.

## Context

Notch requires a secure authentication system that supports:

1. **Email/password login** for initial onboarding and small teams
2. **OAuth 2.0** (Google, GitHub) for frictionless signup
3. **Magic link** email-based passwordless login
4. **Instant session revocation** for security incidents (compromised accounts, employee offboarding)
5. **Multi-workspace support** where a single user can belong to multiple workspaces and switch between them without re-authenticating
6. **CSRF protection** for all state-changing operations

Two primary approaches were evaluated:

| Approach           | Session Revocation | CSRF Risk | Storage      | Scalability          |
| ------------------ | ------------------ | --------- | ------------ | -------------------- |
| JWT (stateless)    | Hard (blocklist)   | Lower*    | Client-side  | Excellent (no lookup)|
| Cookie sessions    | Instant            | Requires CSRF token | Server-side (Redis) | Good (Redis lookup) |

*JWTs in cookies still need CSRF protection. JWTs in Authorization headers avoid CSRF but require JavaScript-accessible storage (localStorage), which is vulnerable to XSS.

## Decision

We adopt **server-side sessions stored in Redis**, delivered via **HTTP-only, Secure, SameSite=Lax cookies**, with **CSRF token protection** for all mutation endpoints.

### Session Architecture

```
  Browser                       NestJS API                    Redis
    |                              |                            |
    |-- POST /auth/login           |                            |
    |   { email, password }        |                            |
    |                              |-- bcrypt.compare()         |
    |                              |-- generate session_id      |
    |                              |-- SET session:{sid} ------>|
    |                              |   { userId, email,         |
    |                              |     activeWorkspaceId,     |
    |                              |     workspaces: [...],     |
    |                              |     csrfSecret,            |
    |                              |     createdAt,             |
    |                              |     lastActivityAt }       |
    |                              |   TTL: 86400 (24h)         |
    |                              |                            |
    |<-- Set-Cookie: sid=xxx;      |                            |
    |    HttpOnly; Secure;         |                            |
    |    SameSite=Lax; Path=/;     |                            |
    |    Max-Age=86400             |                            |
    |                              |                            |
    |<-- X-CSRF-Token: yyy         |                            |
```

### Cookie Configuration

```typescript
// session.config.ts
export const SESSION_CONFIG = {
  name: 'notch.sid',
  secret: process.env.SESSION_SECRET, // 256-bit random, rotated quarterly
  resave: false,
  saveUninitialized: false,
  rolling: true, // Refresh TTL on every request (sliding window)
  cookie: {
    httpOnly: true,       // Not accessible via JavaScript
    secure: true,         // HTTPS only (always in production)
    sameSite: 'lax',      // Sent on top-level navigations, blocked on cross-site POST
    maxAge: 86400 * 1000, // 24 hours in milliseconds
    domain: '.notch.app', // Shared across subdomains
    path: '/',
  },
  store: new RedisStore({
    client: redisClient,
    prefix: 'session:',
    ttl: 86400,
  }),
};
```

### CSRF Protection

For every authenticated session, the server generates a CSRF secret stored in the session. The client receives a CSRF token derived from this secret.

```typescript
// csrf.guard.ts
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const method = request.method;

    // Safe methods do not need CSRF verification
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      return true;
    }

    const token = request.headers['x-csrf-token'];
    const secret = request.session?.csrfSecret;

    if (!token || !secret) {
      throw new ForbiddenException('CSRF token missing');
    }

    if (!csrfTokens.verify(secret, token)) {
      throw new ForbiddenException('CSRF token invalid');
    }

    return true;
  }
}
```

The frontend includes the CSRF token in every mutation request:

```typescript
// api-client.ts
const apiClient = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: {
    'X-CSRF-Token': () => getCsrfToken(), // Retrieved from initial auth response or /auth/csrf endpoint
  },
});
```

### OAuth 2.0 Flow (Google, GitHub)

```
  Browser              NestJS API              OAuth Provider        Redis
    |                      |                        |                  |
    |-- GET /auth/google ->|                        |                  |
    |                      |-- generate state       |                  |
    |                      |-- store state -------------------------------->|
    |<-- 302 Redirect -----|                        |                  |
    |-- Follow redirect --------------------------->|                  |
    |                      |                        |                  |
    |<-- 302 Callback + code ----------------------|                  |
    |-- GET /auth/google/callback?code=xxx&state=yyy                  |
    |                      |-- verify state --------------------------->|
    |                      |-- exchange code ------->|                 |
    |                      |<-- tokens + profile ---|                  |
    |                      |-- find/create user     |                  |
    |                      |-- create session ------------------------------>|
    |<-- Set-Cookie -------|                        |                  |
```

**Key points:**
- OAuth state parameter stored in Redis with 10-minute TTL to prevent CSRF on OAuth flow
- If user email already exists, link OAuth identity to existing account
- If new user, create account and prompt for workspace creation

### Magic Link Flow

```
  Browser              NestJS API              BullMQ             Redis
    |                      |                     |                  |
    |-- POST /auth/magic   |                     |                  |
    |   { email }          |                     |                  |
    |                      |-- generate token     |                  |
    |                      |-- store token (10m TTL) -------------->|
    |                      |-- enqueue email ---->|                  |
    |<-- 200 "Check email" |                     |                  |
    |                      |                     |-- send email     |
    |                      |                     |                  |
    |-- GET /auth/magic/verify?token=xxx         |                  |
    |                      |-- verify token ----------------------------->|
    |                      |-- delete token (single use) --------------->|
    |                      |-- create session ------------------------------>|
    |<-- Set-Cookie -------|                     |                  |
```

**Key points:**
- Magic link tokens are single-use (deleted after verification)
- 10-minute TTL prevents stale links
- Rate limited to 3 requests per email per 15 minutes

### Multi-Workspace Session

A single session supports multiple workspaces. The session stores:

```typescript
interface SessionData {
  userId: string;
  email: string;
  activeWorkspaceId: string;     // Currently active workspace
  workspaces: WorkspaceAccess[]; // All workspaces the user belongs to
  csrfSecret: string;
  createdAt: number;
  lastActivityAt: number;
}

interface WorkspaceAccess {
  workspaceId: string;
  slug: string;
  role: 'owner' | 'admin' | 'member' | 'viewer';
}
```

Switching workspaces does not require re-authentication:

```typescript
// workspace-switch.controller.ts
@Post('auth/workspace/:workspaceId/switch')
async switchWorkspace(
  @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
  @Session() session: SessionData,
) {
  const workspace = session.workspaces.find(w => w.workspaceId === workspaceId);
  if (!workspace) {
    throw new ForbiddenException('Not a member of this workspace');
  }
  session.activeWorkspaceId = workspaceId;
  return { activeWorkspaceId: workspaceId, role: workspace.role };
}
```

### Session Revocation

Instant revocation is achieved by deleting the session from Redis:

```typescript
// Revoke a single session
await redisClient.del(`session:${sessionId}`);

// Revoke all sessions for a user (security incident)
const keys = await redisClient.keys(`session:*`);
for (const key of keys) {
  const session = JSON.parse(await redisClient.get(key));
  if (session?.userId === targetUserId) {
    await redisClient.del(key);
  }
}
```

For efficient user-level revocation at scale, we maintain a secondary index:

```typescript
// On session creation
await redisClient.sAdd(`user_sessions:${userId}`, sessionId);

// Revoke all for user
const sessionIds = await redisClient.sMembers(`user_sessions:${userId}`);
await redisClient.del(sessionIds.map(id => `session:${id}`));
await redisClient.del(`user_sessions:${userId}`);
```

## Consequences

### Positive

- **Instant revocation**: Deleting a Redis key immediately invalidates a session. No waiting for token expiry.
- **No client-side token storage**: HTTP-only cookies cannot be accessed by JavaScript, eliminating XSS-based token theft.
- **Simple multi-workspace**: Workspace switching is a session update, not a new authentication flow.
- **Audit-friendly**: Session metadata (IP, user agent, last activity) is stored server-side for security auditing.
- **Standard patterns**: express-session, connect-redis, and Passport.js are battle-tested libraries with large communities.

### Negative

- **Redis dependency**: Sessions require Redis availability. If Redis goes down, all users are logged out. Mitigated with Redis Cluster and persistence (RDB + AOF).
- **Horizontal scaling**: Every API server must be able to reach the same Redis instance. This is standard but adds a network hop per request.
- **Cookie limitations**: Cookies are domain-scoped. If the API and frontend are on different domains, SameSite and CORS configuration becomes more complex.
- **CSRF overhead**: Every mutation requires the client to include a CSRF token header. This is additional frontend complexity compared to JWT in Authorization header.

### Risks

- **Risk: Redis data loss causes mass logout.** Mitigation: Redis persistence (AOF with fsync every second), Redis Cluster with replication, and graceful re-authentication flow in the frontend.
- **Risk: Session fixation attacks.** Mitigation: Regenerate session ID on login and privilege escalation (workspace switch to higher role). Use express-session's `regenerate()` method.
- **Risk: CSRF token leakage via Referer header.** Mitigation: CSRF tokens are sent in a custom header (X-CSRF-Token), not in URLs. Referrer-Policy header set to `strict-origin-when-cross-origin`.

## Implementation Notes

### Dependencies

```json
{
  "express-session": "^1.18.0",
  "connect-redis": "^7.1.0",
  "ioredis": "^5.3.0",
  "csrf-csrf": "^3.0.0",
  "passport": "^0.7.0",
  "passport-google-oauth20": "^2.0.0",
  "passport-github2": "^0.1.12",
  "bcrypt": "^5.1.1"
}
```

### Rollout Steps

1. Configure Redis session store and express-session middleware
2. Implement email/password login with bcrypt hashing (cost factor 12)
3. Add CSRF token generation and validation guard
4. Implement Google OAuth with Passport.js
5. Implement GitHub OAuth with Passport.js
6. Implement magic link flow with BullMQ email queue
7. Add session revocation endpoints for admin and user self-service
8. Add rate limiting on all auth endpoints (login: 5/min, magic link: 3/15min)

### Password Storage

```typescript
// Bcrypt with cost factor 12 (~250ms on modern hardware)
const BCRYPT_ROUNDS = 12;
const hashedPassword = await bcrypt.hash(plaintext, BCRYPT_ROUNDS);
const isValid = await bcrypt.compare(plaintext, hashedPassword);
```

### Security Headers

```typescript
// Applied globally via Helmet middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'nonce-{random}'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", 'wss://realtime.notch.app'],
    },
  },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: { maxAge: 63072000, includeSubDomains: true, preload: true },
}));
```
