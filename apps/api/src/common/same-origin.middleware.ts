import type { NextFunction, Request, Response } from 'express';
import { env } from './env';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF protection on top of the SameSite=Lax cookie: browsers send Origin with
 * every cross-site write, so a foreign one is refused. Requests without Origin
 * come from servers and tools, which carry no visitor's cookies.
 */
export function sameOrigin(req: Request, res: Response, next: NextFunction): void {
  const { origin } = req.headers;
  if (SAFE.has(req.method) || origin === undefined || origin === env.appUrl) {
    next();
    return;
  }
  res.status(403).json({
    success: false,
    error: { code: 'CROSS_ORIGIN', message: 'Requests from other sites are not allowed' },
    statusCode: 403,
    requestId: '',
  });
}
