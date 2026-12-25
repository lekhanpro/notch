import type { RequestHandler } from 'express';
import session, { type CookieOptions } from 'express-session';
import type { RedisClientType } from 'redis';
import { env } from './env';

export const SESSION_COOKIE = 'notch.sid';
const SESSION_DAYS = 7;

/** Must be repeated when the cookie is cleared. */
export const sessionCookieScope = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: 'lax',
  domain: env.cookieDomain,
  path: '/',
} satisfies CookieOptions;

/** Used by the HTTP server and by Socket.IO. */
export async function createSessionMiddleware(client: RedisClientType): Promise<RequestHandler> {
  // connect-redis cannot be loaded with require(), which this CommonJS build compiles to.
  const { RedisStore } = await import('connect-redis');
  return session({
    store: new RedisStore({ client, prefix: 'notch:sess:' }),
    secret: env.sessionSecret,
    name: SESSION_COOKIE,
    resave: false,
    saveUninitialized: false,
    cookie: { ...sessionCookieScope, maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000 },
  });
}
