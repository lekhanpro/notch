import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// The repository keeps one .env in its root. Real environment variables win.
const envFile = resolve(__dirname, '../../../../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const isProduction = process.env.NODE_ENV === 'production';

function read(name: string, developmentDefault?: string): string {
  const value = process.env[name] || (isProduction ? undefined : developmentDefault);
  if (!value) throw new Error(`Environment variable ${name} is required`);
  return value;
}

export const env = {
  isProduction,
  port: Number(process.env.PORT || 4000),
  databaseUrl: read('DATABASE_URL', 'postgresql://notch_app:notch_app@localhost:5432/notch'),
  redisUrl: read('REDIS_URL', 'redis://localhost:6379'),
  sessionSecret: read('SESSION_SECRET', 'development-only-session-secret'),
  /** Origin of the web app: the only origin that may send cookies. */
  appUrl: read('APP_URL', 'http://localhost:3000').replace(/\/$/, ''),
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,
  /** Number of proxies in front of the API whose X-Forwarded-For is trusted. */
  trustProxy: Number(process.env.TRUST_PROXY || 0),
  authRateLimit: Number(process.env.AUTH_RATE_LIMIT || 10),
  smtpHost: process.env.SMTP_HOST || undefined,
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpUser: process.env.SMTP_USER || undefined,
  smtpPassword: process.env.SMTP_PASSWORD || undefined,
  smtpFrom: process.env.SMTP_FROM || 'noreply@notch.local',
  googleClientId: process.env.GOOGLE_CLIENT_ID || undefined,
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || undefined,
  githubClientId: process.env.GITHUB_CLIENT_ID || undefined,
  githubClientSecret: process.env.GITHUB_CLIENT_SECRET || undefined,
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || undefined,
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || undefined,
  stripeProPriceId: process.env.STRIPE_PRO_PRICE_ID || undefined,
  stripeBusinessPriceId: process.env.STRIPE_BUSINESS_PRICE_ID || undefined,
  openaiApiKey: process.env.OPENAI_API_KEY || undefined,
  openaiBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
  openaiEmbeddingModel: process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small',
  openaiChatModel: process.env.OPENAI_CHAT_MODEL || undefined,
};
