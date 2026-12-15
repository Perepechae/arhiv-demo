import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createSeed } from '../../src/data/seed';
import type { DemoState } from '../../src/data/schema';

const storageKey = 'arhiv-demo:v1';

async function savedState(page: Page): Promise<DemoState> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), storageKey);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    ({ seed, key }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(seed));
    },
    { seed: createSeed(), key: storageKey },
  );
});

test('creates and edits a group and student, keeps data after reload and recalculates membership', async ({
  page,
}) => {
  await page.goto('./#/groups');
  await page.getByRole('button', { name: 'Создать группу', exact: true }).click();
  const groupDialog = page.getByRole('dialog', { name: 'Создать группу', exact: true });
  await groupDialog.getByLabel('Название группы').fill('ИС-101');
  await groupDialog.getByRole('button', { name: 'Создать группу', exact: true }).click();
  await expect(groupDialog.getByRole('alert')).toHaveText('Группа с таким названием уже существует.');
  await groupDialog.getByLabel('Название группы').fill('ИС-999');
  await groupDialog.getByLabel('Описание').fill('Группа для локальной проверки');
  await groupDialog.getByRole('button', { name: 'Создать группу', exact: true }).click();
  await expect(groupDialog).toBeHidden();
  await page.getByRole('link', { name: 'ИС-999', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ИС-999', exact: true })).toBeVisible();
  const groupId = (await savedState(page)).groups.find((group) => group.name === 'ИС-999')!.id;

  await page.getByRole('button', { name: 'Редактировать группу', exact: true }).click();
  const editGroup = page.getByRole('dialog', { name: 'Редактировать группу', exact: true });
  await editGroup.getByLabel('Название группы').fill('ИС-998');
  await editGroup.getByRole('button', { name: 'Сохранить изменения', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ИС-998', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Добавить ученика', exact: true }).first().click();
  const studentDialog = page.getByRole('dialog', { name: 'Добавить ученика', exact: true });
  await studentDialog.getByLabel('Имя ученика').fill('Ученик 77');
  await expect(studentDialog.getByLabel('Группа', { exact: true })).toHaveValue(groupId);
  await studentDialog.getByRole('button', { name: 'Добавить ученика', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Ученики · 1', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Ученик 77', exact: true }).click();
  await page.getByRole('button', { name: 'Редактировать ученика', exact: true }).click();
  const editStudent = page.getByRole('dialog', { name: 'Редактировать ученика', exact: true });
  await editStudent.getByLabel('Имя ученика').fill('Ученик 78');
  await editStudent.getByLabel('Группа', { exact: true }).selectOption('group-2');
  await editStudent.getByRole('button', { name: 'Сохранить изменения', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ученик 78', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'ИС-102', exact: true })).toBeVisible();
  await page.goto(`./#/groups/${groupId}`);
  await expect(page.getByRole('tab', { name: 'Ученики · 0', exact: true })).toBeVisible();
});

test('filters and sorts people and groups and switches the group’s related-work tab by keyboard', async ({
  page,
}) => {
  await page.goto('./#/students');
  await page.getByLabel('Фильтр по группе').selectOption('group-2');
  const students = page.getByRole('region', { name: 'Ученики и их работы' });
  await expect(students.getByRole('row')).toHaveCount(3);
  await page.getByLabel('Сортировка учеников').selectOption('works');
  await expect(students.locator('tbody tr').first()).toContainText('Ученик 03');
  await page.getByRole('searchbox', { name: 'Поиск учеников' }).fill('06');
  await expect(students.getByRole('row')).toHaveCount(2);
  await expect(students).toContainText('Ученик 06');
  await page.getByRole('button', { name: 'Сбросить', exact: true }).click();
  await expect(students.getByRole('row')).toHaveCount(7);

  await page.goto('./#/groups');
  await page.getByLabel('Сортировка групп').selectOption('students');
  await expect(
    page.getByRole('region', { name: 'Учебные группы' }).locator('tbody tr').first(),
  ).toContainText('ИС-101');
  await page.getByRole('searchbox', { name: 'Поиск групп' }).fill('ИС-102');
  await expect(page.getByRole('region', { name: 'Учебные группы' }).getByRole('row')).toHaveCount(2);
  await page.getByRole('link', { name: 'ИС-102', exact: true }).click();
  const studentTab = page.getByRole('tab', { name: /Ученики/ });
  await studentTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: /Работы/ })).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByRole('tabpanel').getByRole('link', { name: 'Открыть работу Исторический квиз', exact: true }),
  ).toBeVisible();
});

test('updates team rules, regenerates and revokes a demo code, removes one member while keeping their profile', async ({
  page,
}) => {
  await page.goto('./#/teams/history');
  await expect(page.getByLabel('Ссылка на приглашение')).toHaveValue(
    /\/arhiv-demo\/#\/submit\/history-project\/join\?work=history$/,
  );
  await page.getByLabel('Кто может обновлять работу').selectOption('creator');
  await page.getByLabel('Разрешить обновления', { exact: true }).uncheck();
  await page.getByLabel('Разрешить присоединение', { exact: true }).uncheck();
  await expect(page.getByText('Присоединение закрыто', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Открыть присоединение', exact: true }).click();
  const changed = (await savedState(page)).works.find((work) => work.id === 'history')!;
  expect(changed.updatePolicy).toBe('creator');
  expect(changed.updatesAllowed).toBe(false);
  expect(changed.joinAllowed).toBe(true);

  await page.getByRole('button', { name: 'Отозвать доступ: Ученик 02', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Отозвать доступ', exact: true }).click();
  expect((await savedState(page)).students.find((student) => student.id === 'student-2')?.revoked).toBe(true);
  const previousCode = (await savedState(page)).students.find((student) => student.id === 'student-2')!.code;
  await page.getByRole('button', { name: 'Выдать новый код: Ученик 02', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Выдать новый код', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Новые коды доступа', exact: true })).toBeVisible();
  const updatedStudent = (await savedState(page)).students.find((student) => student.id === 'student-2')!;
  expect(updatedStudent.code).not.toBe(previousCode);
  expect(updatedStudent.revoked).toBe(false);
  await page.getByRole('button', { name: 'Готово', exact: true }).click();

  await page.getByRole('button', { name: 'Удалить из команды: Ученик 02', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить участников (1)', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Участники команды' }).getByRole('row')).toHaveCount(2);
  await page.reload();
  expect((await savedState(page)).works.find((work) => work.id === 'history')?.authors).toEqual([
    'student-1',
  ]);
  await page.goto('./#/students/student-2');
  await expect(page.getByRole('heading', { name: 'Ученик 02', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Открыть работу Реформы Петра I', exact: true })).toBeVisible();
});

test('statistics shows one row per author, saves a common comment and downloads formula-safe filtered CSV', async ({
  page,
}) => {
  await page.goto('./#/statistics');
  const table = page.getByRole('region', { name: 'Статистика по участникам' });
  await expect(table.getByRole('row')).toHaveCount(17);
  await expect(table.getByRole('link', { name: 'Интерактивная карта', exact: true })).toHaveCount(2);
  await page
    .getByRole('button', { name: 'Проверить список источников перед демонстрацией.', exact: true })
    .first()
    .click();
  const dialog = page.getByRole('dialog', { name: 'Комментарий к работе', exact: true });
  await dialog.getByLabel('Комментарий владельца').fill(' =HYPERLINK("https://example.com")');
  await dialog.getByRole('button', { name: 'Сохранить комментарий', exact: true }).click();
  await expect(
    table.getByRole('button', { name: '=HYPERLINK("https://example.com")', exact: true }),
  ).toHaveCount(2);
  await page.getByRole('searchbox', { name: 'Поиск в статистике' }).fill('Интерактивная карта');
  await expect(table.getByRole('row')).toHaveCount(3);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Экспорт CSV', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('ARHIV-statistics.csv');
  const csv = await readFile((await download.path())!, 'utf8');
  expect(csv).toContain('"\'=HYPERLINK(""https://example.com"")"');
  expect(csv).toContain('Ученик 01');
  expect(csv).toContain('Ученик 02');
  expect(csv).not.toContain('Ученик 03');
  await page.reload();
  await expect(
    page.getByRole('button', { name: '=HYPERLINK("https://example.com")', exact: true }),
  ).toHaveCount(2);
  await page.getByLabel('Фильтр по группе').selectOption('group-2');
  await page.getByLabel('Фильтр по типу работы').selectOption('site');
  await page.getByLabel('Фильтр по решению').selectOption('ready');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table).toContainText('Ученик 03');
  await expect(table).toContainText('Исторический квиз');
});

test('trash supports cancellation after reload, restoration and completion after leaving the page', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-12-15T12:00:00Z') });
  await page.goto('./#/trash');
  await page.getByLabel('Выбрать все удалённые работы').check();
  await page.getByRole('button', { name: 'Удалить выбранные', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Удалить окончательно (1)', exact: true })
    .click();
  expect((await savedState(page)).pendingDeletes).toHaveLength(1);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Отменить удаление', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Отменить удаление', exact: true }).click();
  expect((await savedState(page)).pendingDeletes).toHaveLength(0);
  await page.getByRole('button', { name: 'Восстановить работу Черновик проекта', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'В корзине нет работ', exact: true })).toBeVisible();
  expect((await savedState(page)).works.find((work) => work.id === 'deleted')?.deletedAt).toBeNull();

  // Restore a known isolated fixture, then prove the timer remains active across routes.
  await page.evaluate(({ seed, key }) => localStorage.setItem(key, JSON.stringify(seed)), {
    seed: createSeed(),
    key: storageKey,
  });
  await page.reload();
  await page
    .getByRole('button', { name: 'Удалить окончательно работу Черновик проекта', exact: true })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Удалить окончательно (1)', exact: true })
    .click();
  await page
    .getByRole('navigation', { name: 'Основная навигация' })
    .getByRole('link', { name: 'Статистика', exact: true })
    .click();
  await page.clock.fastForward(10_500);
  await expect
    .poll(async () => (await savedState(page)).works.some((work) => work.id === 'deleted'))
    .toBe(false);
  await page
    .getByRole('navigation', { name: 'Основная навигация' })
    .getByRole('link', { name: 'Корзина', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'В корзине нет работ', exact: true })).toBeVisible();
  expect((await savedState(page)).pendingDeletes).toHaveLength(0);
});

test('restoring one scheduled work leaves the other deletion in its batch pending', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-15T12:00:00Z') });
  const seed = createSeed();
  seed.works.find((work) => work.id === 'peter')!.deletedAt = '2026-12-15T11:00:00Z';
  await page.goto('./#/trash');
  await page.evaluate(({ seed, key }) => localStorage.setItem(key, JSON.stringify(seed)), {
    seed,
    key: storageKey,
  });
  await page.reload();
  await page.getByLabel('Выбрать все удалённые работы').check();
  await page.getByRole('button', { name: 'Удалить выбранные', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Удалить окончательно (2)', exact: true })
    .click();
  await page.getByRole('button', { name: 'Восстановить работу Реформы Петра I', exact: true }).click();
  expect((await savedState(page)).pendingDeletes[0].workIds).toEqual(['deleted']);
  await page.clock.fastForward(10_500);
  await expect
    .poll(async () => (await savedState(page)).works.some((work) => work.id === 'deleted'))
    .toBe(false);
  expect((await savedState(page)).works.find((work) => work.id === 'peter')?.deletedAt).toBeNull();
});

test('all organization routes fit a 320 px viewport without document overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  for (const route of [
    '/students',
    '/groups',
    '/teams',
    '/statistics',
    '/trash',
    '/students/student-1',
    '/groups/group-1',
    '/teams/history',
  ]) {
    await page.goto(`./#${route}`);
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('vite-error-overlay')).toHaveCount(0);
    const sizes = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
    }));
    expect(sizes.document, route).toBeLessThanOrEqual(sizes.viewport);
    expect(sizes.body, route).toBeLessThanOrEqual(sizes.viewport);
  }
});
