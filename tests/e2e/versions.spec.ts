import { expect, test } from '@playwright/test';
import { createSeed } from '../../src/data/seed';

const key = 'arhiv-demo:v1';
test('previous-version preview leaves the active version unchanged and never opens a blocked version', async ({
  page,
}) => {
  await page.goto('./#/work/history/versions');
  await page.getByRole('button', { name: 'Посмотреть версию 1', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Версия 1', exact: true });
  await expect(dialog).toContainText('06.12');
  await expect(dialog).toContainText('12:00');
  await dialog.getByRole('link', { name: 'Открыть выбранную версию', exact: true }).click();
  await expect(page).toHaveURL(/version=history-v1/);
  await expect(page.getByText('Просмотр версии 1 · встроенный пример')).toBeVisible();
  await page.goto('./#/work/history/versions');
  await expect(page.getByRole('row').filter({ hasText: 'Версия 2' })).toContainText('Основная');
  await page.goto('./#/view/unsafe?version=unsafe-v1');
  await expect(page.getByRole('heading', { name: 'Предпросмотр недоступен', exact: true })).toBeVisible();
});

test('manual duplicate merge retains all original histories and supports exact undo', async ({ page }) => {
  const state = createSeed();
  const work = state.works[0];
  work.versions.at(-1)!.file!.digest = 'a'.repeat(64);
  const duplicate = structuredClone(work);
  duplicate.id = 'duplicate';
  duplicate.number = 'ARH-001100';
  duplicate.title = 'Повторная запись';
  duplicate.comment = 'Отдельная заметка';
  state.works.push(duplicate);
  await page.addInitScript(({ key, state }) => localStorage.setItem(key, JSON.stringify(state)), {
    key,
    state,
  });
  await page.goto('./#/work/history/versions');
  await page.getByRole('button', { name: 'Объединить дубли', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Объединить дубли', exact: true });
  await expect(dialog.getByRole('button', { name: 'Объединить выбранные', exact: true })).toBeDisabled();
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Объединить выбранные', exact: true }).click();
  let saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), key);
  expect(saved.works.find((w: { id: string }) => w.id === 'history').versions).toHaveLength(4);
  expect(saved.works.find((w: { id: string }) => w.id === 'history').activeVersion).toBe('history-v2');
  expect(saved.works.find((w: { id: string }) => w.id === 'duplicate').deletedAt).toBeTruthy();
  await page.getByRole('status').getByRole('button', { name: 'Отменить', exact: true }).click();
  saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), key);
  expect(saved.works).toEqual(state.works);
});
