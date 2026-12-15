import { expect, test, type Page } from '@playwright/test';
import { createSeed } from '../../src/data/seed';
import type { DemoState } from '../../src/data/schema';

const storageKey = 'arhiv-demo:v1';
async function seed(page: Page, state = createSeed()) {
  await page.addInitScript(
    ({ key, state }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(state));
    },
    { key: storageKey, state },
  );
}
const read = (page: Page): Promise<DemoState> =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), storageKey);
async function openEdit(page: Page) {
  await page.getByRole('button', { name: 'Действия с работой', exact: true }).click();
  await page
    .getByRole('group', { name: 'Действия с работой', exact: true })
    .getByRole('button', { name: 'Редактировать сведения', exact: true })
    .click();
  return page.getByRole('dialog', { name: 'Редактировать сведения', exact: true });
}

test('work metadata rejects an empty title, cancels cleanly and persists only the edited fields', async ({
  page,
}) => {
  const original = createSeed();
  original.works[0].participantComments = { 'student-1': 'Личная заметка первого участника' };
  await seed(page, original);
  await page.goto('./#/work/history');
  let dialog = await openEdit(page);
  await dialog.getByLabel('Название работы', { exact: true }).fill('');
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(dialog).toBeVisible();
  expect(
    await dialog
      .getByLabel('Название работы', { exact: true })
      .evaluate((input: HTMLInputElement) => input.validity.valueMissing),
  ).toBe(true);
  expect((await read(page)).works).toEqual(original.works);
  await dialog.getByLabel('Название работы', { exact: true }).fill('Отменённое название');
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Действия с работой', exact: true })).toBeFocused();
  expect((await read(page)).works).toEqual(original.works);

  dialog = await openEdit(page);
  await expect(dialog.getByLabel('Название работы', { exact: true })).toHaveValue('Интерактивная карта');
  await dialog.getByLabel('Название работы', { exact: true }).fill('  Уточнённая карта  ');
  await dialog.getByLabel('Тип работы', { exact: true }).selectOption('pdf');
  await dialog
    .getByLabel('Описание', { exact: true })
    .fill('Описание <strong>остаётся обычным текстом</strong>.');
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Уточнённая карта', exact: true })).toBeVisible();
  const expected = structuredClone(original.works);
  Object.assign(expected[0], {
    title: 'Уточнённая карта',
    type: 'pdf',
    description: 'Описание <strong>остаётся обычным текстом</strong>.',
  });
  expect((await read(page)).works).toEqual(expected);
  await expect(page.locator('.description-block')).toContainText(
    'Описание <strong>остаётся обычным текстом</strong>.',
  );
  await expect(page.locator('.description-block p strong')).toHaveCount(0);
});

test('the work comment saves independently of participant notes and stays absent from the student view', async ({
  page,
}) => {
  const original = createSeed();
  original.works[0].participantComments = {
    'student-1': 'Первый участник: проверено',
    'student-2': 'Второй участник: нужны источники',
  };
  await seed(page, original);
  await page.goto('./#/work/history');
  const trigger = page.getByRole('button', { name: 'Комментарий', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Комментарий к работе', exact: true });
  await expect(dialog.getByLabel('Комментарий владельца')).toHaveValue(original.works[0].comment);
  await dialog.getByLabel('Комментарий владельца').fill('Отменённая заметка');
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(trigger).toBeFocused();
  expect((await read(page)).works).toEqual(original.works);
  await trigger.click();
  const comment = 'Общий приватный комментарий: проверить источники перед показом.';
  await dialog.getByLabel('Комментарий владельца').fill(comment);
  await dialog.getByRole('button', { name: 'Сохранить комментарий', exact: true }).click();
  await page.reload();
  await expect(page.locator('.description-block')).toContainText(comment);
  const expected = structuredClone(original.works);
  expected[0].comment = comment;
  expect((await read(page)).works).toEqual(expected);

  await page.goto('./#/submit/history-project/update');
  await page.getByLabel('Ваш логин', { exact: true }).fill('demo-1');
  await page.getByLabel('Личный код доступа', { exact: true }).fill('DEMO-2026');
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByLabel('Ваша работа', { exact: true }).selectOption('history');
  await expect(page.getByRole('heading', { name: 'Загрузить новую версию', exact: true })).toBeVisible();
  await expect(page.getByText(comment, { exact: true })).toHaveCount(0);
  for (const note of Object.values(original.works[0].participantComments)) {
    await expect(page.getByText(note, { exact: true })).toHaveCount(0);
  }
});

test('work participants show the actual roles and groups and open the correct profile and team without changing data', async ({
  page,
}) => {
  const original = createSeed();
  original.students[1].groupId = 'group-2';
  await seed(page, original);
  await page.goto('./#/work/history');
  const trigger = page.getByRole('button', { name: 'Участники', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Участники работы', exact: true });
  await expect(dialog.locator('.list-row')).toHaveCount(2);
  await expect(dialog.locator('.list-row').first()).toContainText('Ученик 01');
  await expect(dialog.locator('.list-row').first()).toContainText('Создатель работы · ИС-101');
  await expect(dialog.locator('.list-row').nth(1)).toContainText('Ученик 02');
  await expect(dialog.locator('.list-row').nth(1)).toContainText('Участник · ИС-102');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await dialog.locator('.list-row').nth(1).getByRole('link', { name: 'Открыть', exact: true }).click();
  await expect(page).toHaveURL(/\/students\/student-2$/);
  await expect(page.getByRole('heading', { name: 'Ученик 02', exact: true })).toBeVisible();
  await page.goBack();
  await trigger.click();
  await dialog.getByRole('link', { name: 'Управлять командой', exact: true }).click();
  await expect(page).toHaveURL(/\/teams\/history$/);
  const result = await read(page);
  expect(result.works).toEqual(original.works);
  expect(result.students).toEqual(original.students);
});

test('library sorting orders the actual filtered records and survives grid changes, reload and browser history', async ({
  page,
}) => {
  const original = createSeed();
  original.works = original.works.slice(0, 3);
  const titles = ['Сортировка Ясень', 'Сортировка Астра', 'Сортировка Маяк'];
  const dates = ['2026-12-12T12:00:00Z', '2026-12-10T12:00:00Z', '2026-12-11T12:00:00Z'];
  original.works.forEach((work, i) => {
    work.title = titles[i];
    work.updatedAt = dates[i];
  });
  await seed(page, original);
  await page.goto('./#/library?view=list&q=Сортировка');
  const listTitles = page
    .getByRole('region', { name: 'Все работы списком' })
    .locator('.work-table-title strong');
  await expect(listTitles).toHaveText(titles);
  await page.getByLabel('Сортировка работ', { exact: true }).selectOption('title');
  await expect(listTitles).toHaveText(['Сортировка Астра', 'Сортировка Маяк', 'Сортировка Ясень']);
  await page.getByRole('button', { name: 'Плитка', exact: true }).click();
  const gridTitles = page.locator('.work-card .card-title');
  await expect(gridTitles).toHaveText(['Сортировка Астра', 'Сортировка Маяк', 'Сортировка Ясень']);
  await page.getByLabel('Сортировка работ', { exact: true }).selectOption('new');
  await expect(gridTitles).toHaveText(['Сортировка Ясень', 'Сортировка Маяк', 'Сортировка Астра']);
  await page.getByLabel('Сортировка работ', { exact: true }).selectOption('old');
  await page.reload();
  await expect(gridTitles).toHaveText(['Сортировка Астра', 'Сортировка Маяк', 'Сортировка Ясень']);
  await expect(page.getByLabel('Поиск работ', { exact: true })).toHaveValue('Сортировка');
  await page.goBack();
  await expect(page.getByLabel('Сортировка работ', { exact: true })).toHaveValue('new');
  await expect(gridTitles).toHaveText(['Сортировка Ясень', 'Сортировка Маяк', 'Сортировка Астра']);
  expect((await read(page)).works).toEqual(original.works);
});

test('the work access screen persists update rules and targets code and revoke actions to one participant', async ({
  page,
}) => {
  const original = createSeed();
  await seed(page, original);
  await page.goto('./#/work/history/access');
  await page.getByLabel('Разрешить обновления', { exact: true }).uncheck();
  await page.getByLabel('Кто может обновлять работу', { exact: true }).selectOption('creator');
  await page.reload();
  await expect(page.getByLabel('Разрешить обновления', { exact: true })).not.toBeChecked();
  await expect(page.getByLabel('Кто может обновлять работу', { exact: true })).toHaveValue('creator');
  const row = page
    .getByRole('region', { name: 'Личный доступ участников' })
    .locator('tbody tr')
    .filter({ hasText: 'Ученик 02' });
  await row.getByRole('button', { name: 'Отозвать доступ', exact: true }).click();
  let dialog = page.getByRole('dialog', { name: 'Отозвать личный доступ?', exact: true });
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  expect((await read(page)).students).toEqual(original.students);
  await row.getByRole('button', { name: 'Отозвать доступ', exact: true }).click();
  await dialog.getByRole('button', { name: 'Отозвать доступ', exact: true }).click();
  await expect(row.getByText('Отозван', { exact: true })).toBeVisible();
  expect((await read(page)).students[0]).toEqual(original.students[0]);
  await row.getByRole('button', { name: 'Восстановить доступ', exact: true }).click();
  await expect(row.getByText('Разрешён', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Новый код', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Выдать новый демонстрационный код?', exact: true });
  await dialog.getByRole('button', { name: 'Создать код', exact: true }).click();
  const newCode = (await read(page)).students[1].code;
  expect(newCode).not.toBe(original.students[1].code);
  await expect(page.getByRole('dialog', { name: 'Новый демонстрационный код', exact: true })).toContainText(
    newCode,
  );
  await page.keyboard.press('Escape');
  await page.reload();
  const result = await read(page);
  expect(result.students[1]).toEqual({ ...original.students[1], code: newCode, revoked: false });
  expect(result.students.filter((student) => student.id !== 'student-2')).toEqual(
    original.students.filter((student) => student.id !== 'student-2'),
  );
  const expected = structuredClone(original.works);
  expected[0].updatesAllowed = false;
  expected[0].updatePolicy = 'creator';
  expect(result.works).toEqual(expected);
});

test('an intentionally empty library remains empty after reload and its action opens the real composer', async ({
  page,
}) => {
  const original = createSeed();
  original.works = [];
  await seed(page, original);
  await page.goto('./#/library');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'В библиотеке пока нет работ', exact: true })).toBeVisible();
  await expect(page.locator('.work-card')).toHaveCount(0);
  expect((await read(page)).works).toEqual([]);
  expect((await read(page)).catalogs).toEqual([]);
  await page.locator('.empty-state').getByRole('link', { name: 'Добавить работу', exact: true }).click();
  await expect(page).toHaveURL(/\/add$/);
  await expect(page.getByRole('heading', { name: 'Добавить работу', exact: true })).toBeVisible();
  expect((await read(page)).works).toEqual([]);
});
