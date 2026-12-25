import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import pinoHttp from 'pino-http';
import { createClient, type RedisClientType } from 'redis';
import { AppModule } from './app.module';
import { env } from './common/env';
import { sameOrigin } from './common/same-origin.middleware';
import { createSessionMiddleware } from './common/session';
import { SessionIoAdapter } from './modules/realtime/session-io.adapter';

export interface RunningApp {
  app: NestExpressApplication;
  close: () => Promise<void>;
}

/** Builds the complete application. main.ts and the integration tests both use it. */
export async function createApp(): Promise<RunningApp> {
  // rawBody keeps the bytes that Stripe signed.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
    logger: process.env.NODE_ENV === 'test' ? ['error'] : undefined,
    abortOnError: false,
  });

  const redis = createClient({ url: env.redisUrl }) as RedisClientType;
  const publisher = redis.duplicate();
  const subscriber = redis.duplicate();
  const clients = [redis, publisher, subscriber];
  for (const client of clients) client.on('error', (error) => console.error('Redis:', error));
  await Promise.all(clients.map((client) => client.connect()));

  app.set('trust proxy', env.trustProxy);
  app.setGlobalPrefix('api');
  app.useBodyParser('json', { limit: '1mb' });
  app.use(helmet());
  app.enableCors({ origin: env.appUrl, credentials: true });
  app.use(
    pinoHttp({
      genReqId: () => randomUUID(),
      level: process.env.NODE_ENV === 'test' ? 'silent' : process.env.LOG_LEVEL || 'info',
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
      ...(process.env.NODE_ENV !== 'production' &&
        process.env.NODE_ENV !== 'test' && {
          transport: { target: 'pino-pretty', options: { singleLine: true } },
        }),
    }),
  );
  app.use(sameOrigin);
  const session = await createSessionMiddleware(redis);
  app.use(session);
  app.useWebSocketAdapter(new SessionIoAdapter(app, session, publisher, subscriber));

  if (!env.isProduction) {
    const config = new DocumentBuilder()
      .setTitle('Notch API')
      .setVersion('0.1.0')
      .addCookieAuth('notch.sid')
      .build();
    SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, config));
  }

  return {
    app,
    close: async () => {
      await app.close();
      await Promise.all(clients.map((client) => client.close()));
    },
  };
}
