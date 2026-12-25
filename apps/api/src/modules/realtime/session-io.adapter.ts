import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type { RequestHandler } from 'express';
import type { RedisClientType } from 'redis';
import type { Server, ServerOptions } from 'socket.io';
import { env } from '../../common/env';

/**
 * Socket.IO that reads the same session cookie as the HTTP API and relays
 * events through Redis, so browsers may be connected to different instances.
 */
export class SessionIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly session: RequestHandler,
    private readonly publisher: RedisClientType,
    private readonly subscriber: RedisClientType,
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const server = super.createIOServer(port, {
      ...options,
      cors: { origin: env.appUrl, credentials: true },
      // CORS does not cover WebSocket handshakes, so check their origin here.
      allowRequest: (req, done) => done(null, req.headers.origin === env.appUrl),
      adapter: createAdapter(this.publisher, this.subscriber),
    } as ServerOptions);
    server.engine.use(this.session);
    return server;
  }
}
