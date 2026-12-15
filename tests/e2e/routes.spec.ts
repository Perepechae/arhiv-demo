import { expect, test } from '@playwright/test';

// Every route pattern, plus representative positive/negative data and query states.
export const routes = [
  '/library',
  '/library?type=site',
  '/library?type=document',
  '/library?type=presentation',
  '/library?type=application',
  '/library?type=other',
  '/library?favorite=1',
  '/catalogs',
  '/catalog/missing',
  '/work/history',
  '/work/peter',
  '/work/webapp',
  '/work/unsafe',
  '/work/missing',
  '/work/history/versions',
  '/work/history/access',
  '/add',
  '/article/new',
  '/assignments',
  '/assignments/new',
  '/assignments/history-project/edit',
  '/links',
  '/links/new',
  '/links/history-project/edit',
  '/inbox',
  '/students',
  '/students/student-1',
  '/groups',
  '/groups/group-1',
  '/teams',
  '/teams/history',
  '/statistics',
  '/trash',
  '/security/quarantine',
  '/security/reports',
  '/security/events',
  '/security/report/history',
  '/security/report/unsafe',
  '/runtime',
  '/runtime/history',
  '/runtime/start/webapp',
  '/runtime/start/game',
  '/runtime/session/missing',
  '/system/monitor',
  '/system/storage',
  '/system/integrations',
  '/system/notifications',
  '/system/settings',
  '/system/sessions',
  '/system/2fa',
  '/system/telegram',
  '/login',
  '/submit/history-project',
  '/submit/history-project/new',
  '/submit/history-project/update',
  '/submit/history-project/join?work=history',
  '/submit/history-project/help',
  '/submit/history-project/success',
  '/submit/design-project',
  '/submit/missing',
  '/view/history',
  '/view/peter',
  '/view/quiz',
  '/view/time',
  '/view/city',
  '/view/webapp',
  '/view/missing',
  '/missing-route',
];

for (const route of routes) {
  test(`route and layout ${route}`, async ({ page }) => {
    const errors: string[] = [];
    const requests: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('request', (request) => {
      if (/^https?:/.test(request.url()) && !request.url().startsWith('http://127.0.0.1:4173/'))
        requests.push(request.url());
    });
    await page.goto(`./#${route}`);
    await expect(page.locator('main').first()).toBeVisible();
    await expect(page.getByRole('heading').first()).toBeVisible();
    await expect(page.getByText('Не удалось открыть экран', { exact: true })).not.toBeVisible();
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
      await page.evaluate(() => document.fonts.ready);
      const layout = await page.evaluate(() => ({
        viewport: window.innerWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
        content: document.querySelector('main')!.getBoundingClientRect().width,
        offenders: Array.from(
          document.querySelectorAll<HTMLElement>('button,input,select,textarea,h1,h2,.panel,.notice'),
        )
          .filter((element) => {
            if (!element.getClientRects().length || element.closest('.visually-hidden')) return false;
            const rect = element.getBoundingClientRect();
            if (!rect.width || !rect.height) return false;
            // The deliberately scrollable table is a contained responsive region.
            if (element.closest('.table-scroll')) return false;
            return rect.left < -1 || rect.right > window.innerWidth + 1;
          })
          .map(
            (element) =>
              `${element.tagName}.${element.className}: ${(element.textContent || element.getAttribute('aria-label') || '').slice(0, 90)}`,
          ),
      }));
      expect(layout.document, `${route} document at ${width}px`).toBeLessThanOrEqual(width + 1);
      expect(layout.body, `${route} body at ${width}px`).toBeLessThanOrEqual(width + 1);
      expect(layout.offenders, `${route} controls at ${width}px`).toEqual([]);
    }
    expect(errors).toEqual([]);
    expect(requests).toEqual([]);
  });
}

for (const width of [360, 390, 768, 1024, 1920]) {
  test(`intermediate responsive widths ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    for (const route of [
      '/library',
      '/work/history',
      '/inbox',
      '/statistics',
      '/system/monitor',
      '/runtime/start/webapp',
      '/submit/history-project/new',
      '/view/quiz',
    ]) {
      await page.goto(`./#${route}`);
      await expect(page.locator('main').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), route).toBeLessThanOrEqual(
        width + 1,
      );
    }
  });
}

test('sidebar and mobile navigation follow the current route', async ({ page }) => {
  await page.goto('./#/library');
  await page.getByRole('button', { name: 'Свернуть меню', exact: true }).click();
  await expect(page.locator('.app-shell')).toHaveClass(/sidebar-compact/);
  await page.getByRole('button', { name: 'Развернуть меню', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Открыть меню', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Навигация' })
    .getByRole('link', { name: 'Хранилище', exact: true })
    .click();
  await expect(page).toHaveURL(/#\/system\/storage$/);
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Хранилище' })).toBeVisible();
});
