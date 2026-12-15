import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { AxeResults } from 'axe-core';
import { createSeed } from '../../src/data/seed';

async function expectReviewedIncomplete(page: Page, result: AxeResults) {
  expect(
    result.incomplete.map((item) => item.id),
    'Only the manually reviewed owner-avatar label check may remain incomplete',
  ).toEqual(result.incomplete.length ? ['label-content-name-mismatch'] : []);

  // Manual review: axe cannot interpret a single nonnumeric letter as a label.
  // Its visual-text check still sees aria-hidden content. This one letter is a
  // decorative avatar; the button's functional accessible name is explicit.
  // No other rule, node, text, or unlabeled avatar is covered by this review.
  for (const item of result.incomplete) {
    expect(item.nodes).toHaveLength(1);
    const node = item.nodes[0];
    expect(node.target).toHaveLength(1);
    const selector = node.target[0];
    if (typeof selector !== 'string') throw new Error('The reviewed avatar must have one CSS target');

    // axe may serialize this same node as .dropdown-trigger. Resolve its original
    // target and require the exact owner button without rewriting the report.
    const target = page.locator(selector);
    await expect(target).toHaveCount(1);
    await expect(target).toBeVisible();
    expect(await target.evaluate((element) => element.matches('button[aria-label="Меню владельца"]'))).toBe(
      true,
    );
    await expect(target).toHaveAccessibleName('Меню владельца');
    await expect(target.locator(':scope > *')).toHaveCount(1);
    const avatar = target.locator(':scope > .avatar');
    await expect(avatar).toHaveCount(1);
    await expect(avatar).toHaveAttribute('aria-hidden', 'true');
    await expect(avatar).toHaveText(/^\p{L}$/u);
    await expect(target).toHaveText(/^\p{L}$/u);
  }
}

const pages = [
  '/library',
  '/work/history',
  '/work/history/versions',
  '/add',
  '/article/new',
  '/assignments/new',
  '/inbox',
  '/students',
  '/groups/group-1',
  '/statistics',
  '/statistics?work=history&participant=student-2',
  '/teams/history?state=join-closed',
  '/teams/history?state=remove&member=student-2',
  '/system/monitor',
  '/system/settings',
  '/system/storage/full',
  '/runtime/start/webapp',
  '/runtime/remote',
  '/submit/history-project',
  '/submit/history-project/new',
  '/submit/history-project/update',
  '/login',
  '/view/quiz',
];
for (const route of pages) {
  test(`WCAG 2.2 AA ${route}`, async ({ page }, testInfo) => {
    if (route === '/teams/history?state=join-closed') {
      const state = createSeed();
      state.works.find((work) => work.id === 'history')!.joinAllowed = false;
      await page.addInitScript((data) => localStorage.setItem('arhiv-demo:v1', JSON.stringify(data)), state);
    }
    await page.goto(`./#${route}`);
    await expect(page.locator('main').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    await testInfo.attach('axe-results.json', {
      body: JSON.stringify(result, null, 2),
      contentType: 'application/json',
    });
    expect(
      result.violations.map((item) => ({
        id: item.id,
        impact: item.impact,
        description: item.description,
        nodes: item.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })),
      })),
    ).toEqual([]);
    await expectReviewedIncomplete(page, result);
  });
}

test('mobile menu and filter dialogs are labeled and accessible', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/library');
  for (const trigger of ['Открыть меню', 'Фильтры']) {
    await page.getByRole('button', { name: trigger, exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    await testInfo.attach(`axe-${trigger}.json`, {
      body: JSON.stringify(result, null, 2),
      contentType: 'application/json',
    });
    expect(
      result.violations.map((item) => ({ id: item.id, targets: item.nodes.map((node) => node.target) })),
    ).toEqual([]);
    await expectReviewedIncomplete(page, result);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: trigger, exact: true })).toBeFocused();
  }
});

test('catalog creation and context menu retain accessible names and keyboard focus', async ({
  page,
}, testInfo) => {
  await page.goto('./#/library');
  const create = page.getByRole('button', { name: 'Создать каталог', exact: true });
  await create.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('Создать каталог');
  await page.getByLabel('Название каталога', { exact: true }).fill('Проекты');
  const formResult = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  await testInfo.attach('axe-catalog-form.json', {
    body: JSON.stringify(formResult, null, 2),
    contentType: 'application/json',
  });
  expect(formResult.violations).toEqual([]);
  await expectReviewedIncomplete(page, formResult);
  await dialog.getByRole('button', { name: 'Создать каталог', exact: true }).click();
  const actions = page.getByRole('button', { name: 'Действия с каталогом', exact: true });
  await actions.click();
  await expect(page.getByRole('button', { name: 'Переименовать', exact: true })).toBeVisible();
  const menuResult = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  await testInfo.attach('axe-catalog-menu.json', {
    body: JSON.stringify(menuResult, null, 2),
    contentType: 'application/json',
  });
  expect(menuResult.violations).toEqual([]);
  await expectReviewedIncomplete(page, menuResult);
  await page.keyboard.press('Escape');
  await expect(actions).toBeFocused();
});
