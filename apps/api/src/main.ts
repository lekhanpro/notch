import 'reflect-metadata';
import { createApp } from './app';
import { env } from './common/env';

async function main(): Promise<void> {
  const { app, close } = await createApp();
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void close().then(() => process.exit(0)));
  }
  await app.listen(env.port);
  console.log(`Notch API on http://localhost:${env.port}/api`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
