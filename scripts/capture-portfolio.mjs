/* global document, window */
// These globals are used only in callbacks evaluated inside the browser.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const destination = path.join(root, 'docs', 'images');
const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'],
  { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] },
);
let browser;
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Preview did not start in 30 seconds')), 30_000);
    server.stdout.on('data', (data) => {
      if (String(data).includes('Local:')) {
        clearTimeout(timer);
        resolve();
      }
    });
    server.once('error', reject);
    server.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Preview exited before capture (${code})`));
    });
  });
  await mkdir(destination, { recursive: true });
  browser = await chromium.launch({
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
      : {}),
  });
  const examples = [
    { file: 'arhiv-library.png', route: '/library', width: 1440, height: 1000 },
    { file: 'arhiv-work.png', route: '/work/history', width: 1440, height: 1000 },
    { file: 'arhiv-mobile.png', route: '/library', width: 390, height: 844 },
  ];
  for (const example of examples) {
    const context = await browser.newContext({
      viewport: { width: example.width, height: example.height },
      deviceScaleFactor: 2,
      locale: 'ru-RU',
      timezoneId: 'Europe/Moscow',
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:4173/arhiv-demo/#${example.route}`);
    await page.locator('main h1').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(1, 1);
    if (errors.length) throw new Error(errors.join('\n'));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    if (overflow) throw new Error(`Overflow before capture: ${example.file}`);
    await page.screenshot({
      path: path.join(destination, example.file),
      fullPage: false,
      animations: 'disabled',
    });
    await context.close();
  }
  await writeFile(
    path.join(destination, 'capture-manifest.json'),
    JSON.stringify(
      {
        browser: browser.version(),
        deviceScaleFactor: 2,
        source: 'Unmodified production application rendered by Playwright; no generated or composited UI.',
        images: examples,
      },
      null,
      2,
    ) + '\n',
  );
  console.log(`Captured ${examples.length} presentation images in docs/images`);
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
