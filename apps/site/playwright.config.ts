import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  // Not .spec or .test, which bun test would pick up.
  testMatch: '*.e2e.ts',
  timeout: 240_000,
  fullyParallel: true,
  workers: 2,
  outputDir: '../../node_modules/.cache/e2e',
  reporter: 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: 'http://127.0.0.1:4173/boardgames/',
    launchOptions: { ...(process.env.CHROMIUM && { executablePath: process.env.CHROMIUM }) },
  },
  webServer: {
    command: 'node e2e/services.mjs',
    url: 'http://127.0.0.1:4173/boardgames/',
    reuseExistingServer: true,
  },
});
