import { expect, test, type Page } from '@playwright/test';
import { createSeed } from '../../src/data/seed';
import type { DemoState } from '../../src/data/schema';

const storageKey = 'arhiv-demo:v1';
const errors = new WeakMap<Page, string[]>();
const emptyZip = Buffer.from('504b05060000000000000000000000000000000000000000', 'hex');

async function state(page: Page): Promise<DemoState> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), storageKey);
}

async function prepareFailure(page: Page, title: string) {
  await page.goto('./#/add');
  await page
    .getByLabel('Прикрепить тестовый файл', { exact: true })
    .setInputFiles({ name: 'missing-entry.zip', mimeType: 'application/zip', buffer: emptyZip });
  await expect(page.getByText('missing-entry.zip', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByLabel('Название работы', { exact: true }).fill(title);
  await page.getByLabel('Тип работы', { exact: true }).selectOption('site');
  await page
    .getByLabel('Описание', { exact: true })
    .fill('Сведения сохраняются, содержимое архива не исполняется.');
  await page.getByLabel('Демонстрационный сценарий', { exact: true }).selectOption('missing-index');
  await page.getByRole('button', { name: 'Добавить и опубликовать', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Не удалось опубликовать', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Не удалось опубликовать', exact: true })).toBeFocused();
  await expect(page.getByText('Не найдена точка входа index.html', { exact: true })).toBeVisible();
  await expect(page.getByText('Архив не распаковывался и не проверялся', { exact: false })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  page.on('pageerror', (error) => errors.get(page)!.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.get(page)!.push(message.text());
  });
  await page.addInitScript(
    ({ key, seed }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(seed));
    },
    { key: storageKey, seed: createSeed() },
  );
});

test.afterEach(async ({ page }) => {
  expect(errors.get(page), 'No page errors or CSP violations').toEqual([]);
});

test('selected publication failure creates no work and can be changed to success', async ({ page }) => {
  await prepareFailure(page, 'Сценарий повторной публикации');
  let data = await state(page);
  expect(data.works).toHaveLength(createSeed().works.length);
  expect(data.events.some((event) => event.title === 'Ошибка публикации · демо')).toBe(true);
  await page.getByRole('button', { name: 'Вернуться к параметрам', exact: true }).click();
  await expect(page.getByLabel('Название работы', { exact: true })).toHaveValue(
    'Сценарий повторной публикации',
  );
  await expect(page.getByLabel('Демонстрационный сценарий', { exact: true })).toHaveValue('missing-index');
  await page.getByLabel('Демонстрационный сценарий', { exact: true }).selectOption('success');
  await page.getByRole('button', { name: 'Добавить и опубликовать', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Работа добавлена в демобиблиотеку', exact: true }),
  ).toBeVisible();
  data = await state(page);
  const added = data.works.find((work) => work.title === 'Сценарий повторной публикации');
  expect(data.works).toHaveLength(createSeed().works.length + 1);
  expect(added?.status).toBe('ready');
  expect(added?.trustedDemo).toBe(false);
  await page.getByRole('link', { name: 'Открыть работу', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Сценарий повторной публикации', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Открыть сайт', exact: true })).toHaveCount(0);
});

test('a failed publication can be saved as a draft without repeating the selected error', async ({
  page,
}) => {
  await prepareFailure(page, 'Черновик после ошибки');
  await page.getByRole('button', { name: 'Сохранить как черновик', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Черновик сохранён', exact: true })).toBeVisible();
  let data = await state(page);
  const draft = data.works.find((work) => work.title === 'Черновик после ошибки');
  expect(data.works).toHaveLength(createSeed().works.length + 1);
  expect(draft?.status).toBe('draft');
  expect(draft?.versions[0].status).toBe('draft');
  expect(draft?.versions[0].file?.name).toBe('missing-entry.zip');
  expect(draft?.trustedDemo).toBe(false);
  await page.getByRole('link', { name: 'Открыть работу', exact: true }).click();
  await page.reload();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Черновик после ошибки', exact: true }),
  ).toBeVisible();
  data = await state(page);
  expect(data.works.find((work) => work.id === draft?.id)?.status).toBe('draft');
});

test('the error screen stays within a phone viewport and permits replacing the source', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepareFailure(page, 'Замена источника');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Заменить источник', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Продолжить', exact: true })).toBeVisible();
  await page
    .getByLabel('Прикрепить тестовый файл', { exact: true })
    .setInputFiles({ name: 'replacement.zip', mimeType: 'application/zip', buffer: emptyZip });
  await expect(page.getByText('replacement.zip', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByLabel('Название работы', { exact: true })).toHaveValue('Замена источника');
  await page.getByLabel('Демонстрационный сценарий', { exact: true }).selectOption('success');
  await page.getByRole('button', { name: 'Добавить и опубликовать', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Работа добавлена в демобиблиотеку', exact: true }),
  ).toBeVisible();
  const added = (await state(page)).works.find((work) => work.title === 'Замена источника');
  expect(added?.versions[0].file?.name).toBe('replacement.zip');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
