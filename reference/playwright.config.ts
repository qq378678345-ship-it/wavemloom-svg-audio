import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4177',
    channel: 'msedge',
    headless: true,
    viewport: { width: 1280, height: 900 },
  },
  webServer: {
    command: 'npm run preview',
    url: 'http://127.0.0.1:4177',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
