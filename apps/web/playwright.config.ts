import { defineConfig, devices } from '@playwright/test';

const WEB_PORT = 3100;
const API_PORT = 4100;
const url = `http://localhost:${WEB_PORT}`;
const api = `http://localhost:${API_PORT}`;
const executablePath = process.env.CHROMIUM_PATH;

/**
 * Runs the built API and web app against the database in DATABASE_URL, which
 * needs the migrations and the seed. Build first: NEXT_PUBLIC_SOCKET_URL and
 * API_URL must be http://localhost:4100 at that time (see `pnpm test:e2e`).
 */
export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: url,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'node ../api/dist/main.js',
      url: `${api}/api/health`,
      env: { PORT: String(API_PORT), APP_URL: url, AUTH_RATE_LIMIT: '1000' },
      reuseExistingServer: false,
    },
    {
      command: `next start -p ${WEB_PORT}`,
      url: `${url}/login`,
      reuseExistingServer: false,
    },
  ],
});
