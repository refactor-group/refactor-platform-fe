import { defineConfig, devices } from '@playwright/test';

const isCI = !!process.env.CI;

export default defineConfig({
  testDir: './__tests__/e2e',
  testMatch: '**/*.spec.ts',
  /* Live specs need a seeded backend; don't load them unless LIVE_E2E is set. */
  testIgnore: process.env.LIVE_E2E ? [] : '**/*-live.spec.ts',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: isCI,
  /* Retry on CI only */
  retries: isCI ? 2 : 0,
  /* 3 workers per CI shard, leaving a core for the app server; 4 saturated the runner. */
  workers: isCI ? 3 : undefined,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: 'html',
  /* Prevent indefinite hangs in CI. The clean suite runs ~4.5m, so a 5m cap
   * left no room for the `retries: 2` budget below — one flaky test's retries
   * would tip the suite over and the global timeout would guillotine the whole
   * remaining run, turning a recoverable flake into a hard failure. */
  globalTimeout: isCI ? 15 * 60 * 1000 : undefined,
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('/')`. */
    baseURL: 'http://localhost:3000',

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
    
    /* Screenshots on failure */
    screenshot: 'only-on-failure',
    
    /* Video on failure */
    video: 'retain-on-failure',
  },

  /* Chromium runs every test; @cross-browser adds firefox and webkit, @phone adds the mobile projects. */
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },

    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
      grep: /@cross-browser/,
    },

    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
      grep: /@cross-browser/,
    },

    /* Test against mobile viewports. */
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
      grep: /@phone/,
    },
    {
      name: 'Mobile Safari',
      use: { ...devices['iPhone 12'] },
      grep: /@phone/,
    },
  ],

  /* Run your local dev server before starting the tests.
   * In CI the app is already built with output: 'standalone', so use the
   * standalone server directly — it starts instantly instead of `next dev`
   * which recompiles on demand. The CI workflow copies static assets into
   * the standalone directory before running tests (mirroring the Dockerfile). */
  webServer: {
    command: isCI ? 'node .next/standalone/server.js' : 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !isCI,
  },
});