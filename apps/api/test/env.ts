// Runs before any application module reads its configuration.
const database = 'postgresql://%s@localhost:5432/notch_test';
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= database.replace('%s', 'notch_app:notch_app');
process.env.DATABASE_ADMIN_URL ??= database.replace('%s', 'notch:notch');
process.env.REDIS_URL ??= 'redis://localhost:6379';
Object.assign(process.env, {
  APP_URL: 'http://localhost:3000',
  AUTH_RATE_LIMIT: '1000',
  SMTP_HOST: 'smtp.invalid', // MailService.send is replaced in every test
  STRIPE_SECRET_KEY: 'sk_test_dummy',
  STRIPE_WEBHOOK_SECRET: 'whsec_dummy',
  STRIPE_PRO_PRICE_ID: 'price_pro',
  STRIPE_BUSINESS_PRICE_ID: 'price_business',
  OPENAI_API_KEY: 'dummy',
  OPENAI_CHAT_MODEL: 'dummy',
  OPENAI_BASE_URL: 'http://127.0.0.1:9', // unreachable; ai.test.ts starts a stand-in
});
