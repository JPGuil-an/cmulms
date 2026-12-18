import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests against the running dev stack (php artisan serve on :8000, Vite on :5173,
 * seeded database). Uses the locally installed Microsoft Edge, so no browser download is needed;
 * set E2E_CHANNEL=chrome (or install Playwright's Chromium) on other machines.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    channel: process.env.E2E_CHANNEL ?? 'msedge',
    trace: 'retain-on-failure',
  },
});
