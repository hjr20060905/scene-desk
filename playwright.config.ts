import { defineConfig } from '@playwright/test'

/**
 * End-to-end tests drive the built Electron app through Playwright. They do not
 * use a browser fixture: each test launches `out/main/index.js` with its own
 * temporary userData directory.
 */
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.e2e.mjs',
  timeout: 120_000,
  expect: {
    timeout: 15_000
  },
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list'
})
