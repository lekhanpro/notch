import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

const envFile = `${__dirname}/../../.env`;
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  // Migrations run as the schema owner, never as the role the API connects with.
  datasource: { url: process.env.DATABASE_ADMIN_URL ?? '' },
});
