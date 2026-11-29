import fs from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const chromeChannel =
  process.env.PLAYWRIGHT_CHANNEL ||
  (process.platform === 'darwin' && fs.existsSync('/Applications/Google Chrome.app')
    ? 'chrome'
    : undefined);

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  retries: process.env.CI ? 2 : 0,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3099',
    trace: 'on-first-retry',
  },
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: 'npx next start -p 3099',
        url: 'http://localhost:3099/api/v1/health',
        reuseExistingServer: false,
        timeout: 60_000,
      },
  projects: [
    {
      name: 'desktop-1280x800',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        channel: chromeChannel,
      },
    },
    {
      name: 'mobile-375x812',
      use: {
        ...devices['Pixel 5'],
        viewport: { width: 375, height: 812 },
        channel: chromeChannel,
      },
    },
  ],
});
