import { PrismaClient } from '@prisma/client';
import { Redis } from 'ioredis';
import { beforeAll, afterAll, afterEach, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Test Database Client
// ---------------------------------------------------------------------------

let prisma: PrismaClient;
let redis: Redis;

beforeAll(async () => {
  const databaseUrl = process.env.DATABASE_URL || 'postgresql://notch_test:notch_test_password@localhost:5432/notch_test';
  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

  prisma = new PrismaClient({
    datasources: {
      db: { url: databaseUrl },
    },
    log: process.env.DEBUG_SQL ? ['query', 'error', 'warn'] : ['error'],
  });

  await prisma.$connect();

  redis = new Redis(redisUrl, {
    maxRetriesPerRequest: 3,
    lazyConnect: true,
  });

  await redis.connect();

  // Store on globalThis for access in test helpers
  (globalThis as any).__TEST_PRISMA__ = prisma;
  (globalThis as any).__TEST_REDIS__ = redis;
});

afterEach(async () => {
  // Clear all mocks between tests
  vi.clearAllMocks();
  vi.restoreAllMocks();

  // Flush Redis test data between tests
  if (redis) {
    await redis.flushdb();
  }
});

afterAll(async () => {
  // Disconnect database
  if (prisma) {
    await prisma.$disconnect();
  }

  // Disconnect Redis
  if (redis) {
    redis.disconnect();
  }
});

// ---------------------------------------------------------------------------
// Global Utilities
// ---------------------------------------------------------------------------

/**
 * Returns the shared test PrismaClient instance.
 */
export function getTestPrisma(): PrismaClient {
  return (globalThis as any).__TEST_PRISMA__ as PrismaClient;
}

/**
 * Returns the shared test Redis instance.
 */
export function getTestRedis(): Redis {
  return (globalThis as any).__TEST_REDIS__ as Redis;
}
