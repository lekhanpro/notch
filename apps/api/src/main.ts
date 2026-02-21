import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import RedisStore from 'connect-redis';
import Redis from 'ioredis';
import pinoHttp from 'pino-http';
import pino from 'pino';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';

async function bootstrap(): Promise<void> {
  const logger = pino({
    level: process.env['LOG_LEVEL'] || 'info',
    transport:
      process.env['NODE_ENV'] !== 'production'
        ? { target: 'pino-pretty', options: { colorize: true } }
        : undefined,
  });

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });

  // Security headers
  app.use(helmet());

  // CORS
  app.enableCors({
    origin: process.env['APP_URL'] || 'http://localhost:3000',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Workspace-Id', 'X-Request-Id'],
  });

  // Structured logging
  app.use(
    pinoHttp({
      logger,
      customProps: (req: Record<string, unknown>) => ({
        requestId: req['id'],
      }),
    }),
  );

  // Cookie parser
  app.use(cookieParser(process.env['COOKIE_SECRET'] || 'notch-dev-secret'));

  // Session with Redis store
  const redisUrl = process.env['REDIS_URL'] || 'redis://localhost:6379';
  const redisClient = new Redis(redisUrl);

  const redisStore = new RedisStore({
    client: redisClient,
    prefix: 'notch:sess:',
  });

  app.use(
    session({
      store: redisStore,
      secret: process.env['SESSION_SECRET'] || 'notch-session-secret-dev',
      resave: false,
      saveUninitialized: false,
      name: 'notch.sid',
      cookie: {
        httpOnly: true,
        secure: process.env['NODE_ENV'] === 'production',
        sameSite: process.env['NODE_ENV'] === 'production' ? 'none' : 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      },
    }),
  );

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      forbidNonWhitelisted: true,
    }),
  );

  // Global exception filter
  app.useGlobalFilters(new HttpExceptionFilter());

  // Swagger API docs
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Notch API')
    .setDescription('Multi-Tenant Task Management SaaS API')
    .setVersion('0.1.0')
    .addCookieAuth('notch.sid')
    .addApiKey({ type: 'apiKey', name: 'X-Workspace-Id', in: 'header' }, 'workspace-id')
    .addTag('auth', 'Authentication endpoints')
    .addTag('workspaces', 'Workspace management')
    .addTag('boards', 'Board and column management')
    .addTag('tasks', 'Task management')
    .addTag('comments', 'Comment management')
    .addTag('notifications', 'Notification management')
    .addTag('billing', 'Billing and subscription')
    .addTag('audit', 'Audit log')
    .addTag('ai', 'AI-powered features')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  // Stripe webhook needs raw body - handled by the billing controller route config
  // so we use express json as default
  app.useBodyParser('json', { limit: '10mb' });

  const port = parseInt(process.env['PORT'] || '4000', 10);
  await app.listen(port);

  logger.info(`Notch API server running on http://localhost:${port}`);
  logger.info(`Swagger docs available at http://localhost:${port}/api/docs`);
}

bootstrap();
