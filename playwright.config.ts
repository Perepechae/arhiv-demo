import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

const qaDirectory = process.env.ARHIV_QA_DIR;
const htmlDirectory =
  process.env.PLAYWRIGHT_HTML_OUTPUT_DIR ??
  (qaDirectory ? path.join(qaDirectory, 'html') : 'playwright-report');
const testOutputDirectory =
  process.env.PLAYWRIGHT_TEST_OUTPUT_DIR ??
  (qaDirectory ? path.join(qaDirectory, 'test-results') : 'test-results');
const jsonOutputFile =
  process.env.PLAYWRIGHT_JSON_OUTPUT_FILE ??
  (qaDirectory ? path.join(qaDirectory, 'results.json') : 'test-results/results.json');
const chromiumExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
const baseURL = 'http://127.0.0.1:4173/arhiv-demo/';
const viewport = { width: 1440, height: 1000 };

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  timeout: 45_000,
  globalTimeout: 20 * 60 * 1000,
  expect: { timeout: 10_000 },
  outputDir: testOutputDirectory,
  reporter: [
    ['list'],
    ['html', { outputFolder: htmlDirectory, open: 'never' }],
    ['json', { outputFile: jsonOutputFile }],
  ],
  use: {
    baseURL,
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
    colorScheme: 'light',
    reducedMotion: 'reduce',
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport,
        ...(chromiumExecutable
          ? {
              launchOptions: { executablePath: chromiumExecutable },
            }
          : {}),
      },
    },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport } },
  ],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
