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
  await page.getByRole('button', { name: 'Закрыть присоединение', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Присоединение закрыто', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/teams\/history\?state=join-closed$/);
  await expect(page.getByRole('region', { name: 'Участники команды' })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Присоединение закрыто', exact: true })).toBeVisible();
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

  const removeTrigger = page.getByRole('button', { name: 'Удалить из команды: Ученик 02', exact: true });
  await removeTrigger.click();
  await expect(page.getByRole('heading', { name: 'Удаление участника', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await savedState(page)).works.find((work) => work.id === 'history')?.authors).toEqual([
    'student-1',
    'student-2',
  ]);
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(removeTrigger).toBeFocused();
  await removeTrigger.click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Удалить Ученик 02?', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Удалить участников (1)', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Участники команды' }).getByRole('row')).toHaveCount(2);
  await page.reload();
  expect((await savedState(page)).works.find((work) => work.id === 'history')?.authors).toEqual([
    'student-1',
  ]);
  await page.goto('./#/students/student-2');
  await expect(page.getByRole('heading', { name: 'Ученик 02', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Открыть работу Реформы Петра I', exact: true })).toBeVisible();
});

test('team removal state rejects a creator and a stale member without changing their profiles or other work', async ({
  page,
}) => {
  await page.goto('./#/teams/history?state=remove&member=student-1');
  await expect(page.getByRole('heading', { name: 'Удаление участника', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Удалить участников (1)', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  expect((await savedState(page)).works.find((work) => work.id === 'history')?.authors).toEqual([
    'student-1',
    'student-2',
  ]);

  await page.getByRole('button', { name: 'Удалить из команды: Ученик 02', exact: true }).click();
  await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key)!);
    saved.works.find((work: { id: string }) => work.id === 'history').authors = ['student-1'];
    localStorage.setItem(key, JSON.stringify(saved));
  }, storageKey);
  await page.reload();
  await expect(page.getByText('Выбранные участники уже не входят в команду.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Удалить участников (0)', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  const unchanged = await savedState(page);
  expect(unchanged.students.some((student) => student.id === 'student-2')).toBe(true);
  expect(unchanged.works.find((work) => work.id === 'peter')?.authors).toContain('student-2');
});

test('statistics keeps participant notes independent, preserves the work comment and exports safe filtered CSV', async ({
  page,
}) => {
  await page.goto('./#/statistics');
  const table = page.getByRole('region', { name: 'Статистика по участникам' });
  await expect(table.getByRole('row')).toHaveCount(17);
  await expect(table.getByRole('link', { name: 'Интерактивная карта', exact: true })).toHaveCount(2);
  const historyRows = table.locator('tbody tr').filter({ hasText: 'Интерактивная карта' });
  const firstAuthor = historyRows.filter({ hasText: 'Ученик 01' });
  const secondAuthor = historyRows.filter({ hasText: 'Ученик 02' });
  await firstAuthor.getByRole('button', { name: 'Добавить комментарий', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Комментарий к работе', exact: true });
  await expect(dialog.getByLabel('Комментарий владельца')).toHaveValue('');
  await dialog.getByLabel('Комментарий владельца').fill(' =HYPERLINK("https://example.com")');
  await dialog.getByRole('button', { name: 'Сохранить комментарий', exact: true }).click();
  await expect(
    table.getByRole('button', { name: '=HYPERLINK("https://example.com")', exact: true }),
  ).toHaveCount(1);
  await secondAuthor.getByRole('button', { name: 'Добавить комментарий', exact: true }).click();
  await expect(dialog.getByLabel('Комментарий владельца')).toHaveValue('');
  await dialog.getByLabel('Комментарий владельца').fill('Вклад второго участника проверен');
  await dialog.getByRole('button', { name: 'Сохранить комментарий', exact: true }).click();
  const sharedWork = (await savedState(page)).works.find((work) => work.id === 'history')!;
  expect(sharedWork.comment).toBe('Проверить список источников перед демонстрацией.');
  expect(sharedWork.participantComments).toEqual({
    'student-1': '=HYPERLINK("https://example.com")',
    'student-2': 'Вклад второго участника проверен',
  });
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
  expect(csv).toContain('"Комментарий об участнике";"Общий комментарий к работе"');
  expect(csv).toContain('Вклад второго участника проверен');
  expect(csv.match(/HYPERLINK/g)).toHaveLength(1);
  await page.reload();
  await expect(
    page.getByRole('button', { name: '=HYPERLINK("https://example.com")', exact: true }),
  ).toHaveCount(1);
  await firstAuthor.getByRole('button', { name: '=HYPERLINK("https://example.com")', exact: true }).click();
  await dialog.getByRole('button', { name: 'Очистить комментарий', exact: true }).click();
  await dialog.getByRole('button', { name: 'Сохранить комментарий', exact: true }).click();
  await expect(firstAuthor.getByRole('button', { name: 'Добавить комментарий', exact: true })).toBeVisible();
  await expect(
    secondAuthor.getByRole('button', { name: 'Вклад второго участника проверен', exact: true }),
  ).toBeVisible();
  expect((await savedState(page)).works.find((work) => work.id === 'history')?.comment).toBe(
    sharedWork.comment,
  );
  await page.getByLabel('Фильтр по группе').selectOption('group-2');
  await page.getByLabel('Фильтр по типу работы').selectOption('site');
  await page.getByLabel('Фильтр по решению').selectOption('ready');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table).toContainText('Ученик 03');
  await expect(table).toContainText('Исторический квиз');
});

test('statistics assignment filter combines with group, format, decision and search and resets completely', async ({
  page,
}) => {
  const seed = createSeed();
  seed.works.find((work) => work.id === 'city')!.assignmentId = 'design-project';
  seed.works.find((work) => work.id === 'pdf')!.assignmentId = 'design-project';
  await page.goto('./#/statistics');
  await page.evaluate(({ seed, key }) => localStorage.setItem(key, JSON.stringify(seed)), {
    seed,
    key: storageKey,
  });
  await page.reload();
  const table = page.getByRole('region', { name: 'Статистика по участникам' });
  await page.getByLabel('Фильтр по заданию', { exact: true }).selectOption('design-project');
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await expect(table).toContainText('Город и время');
  await expect(table).toContainText('Источники по истории');
  await expect(table).not.toContainText('Интерактивная карта');
  await page.getByLabel('Фильтр по группе').selectOption('group-2');
  await page.getByLabel('Фильтр по типу работы').selectOption('pdf');
  await page.getByLabel('Фильтр по решению').selectOption('ready');
  await page.getByRole('searchbox', { name: 'Поиск в статистике' }).fill('Источники');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await expect(table).toContainText('Ученик 03');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Экспорт CSV', exact: true }).click();
  const csv = await readFile((await (await downloadPromise).path())!, 'utf8');
  expect(csv).toContain('Архитектура города');
  expect(csv).toContain('Источники по истории');
  expect(csv).not.toContain('Город и время');
  await page.getByLabel('Фильтр по типу работы').selectOption('site');
  await expect(
    page.getByRole('heading', { name: 'Нет записей по выбранным условиям', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Сбросить', exact: true }).click();
  await expect(page.getByLabel('Фильтр по заданию', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Фильтр по группе')).toHaveValue('');
  await expect(page.getByLabel('Фильтр по типу работы')).toHaveValue('');
  await expect(page.getByLabel('Фильтр по решению')).toHaveValue('');
  await expect(page.getByRole('searchbox', { name: 'Поиск в статистике' })).toHaveValue('');
  await expect(table.locator('tbody tr')).toHaveCount(16);
});

test('statistics column sorting changes row order in both directions and exposes aria-sort', async ({
  page,
}) => {
  await page.goto('./#/statistics');
  const table = page.getByRole('region', { name: 'Статистика по участникам' });
  const studentSort = table.getByRole('button', { name: 'Сортировать: Ученик / группа', exact: true });
  await studentSort.click();
  await expect(studentSort.locator('..')).toHaveAttribute('aria-sort', 'ascending');
  await expect(table.locator('tbody tr').first()).toContainText('Ученик 01');
  await studentSort.click();
  await expect(studentSort.locator('..')).toHaveAttribute('aria-sort', 'descending');
  await expect(table.locator('tbody tr').first()).toContainText('Ученик 06');
  await expect(page.getByLabel('Сортировка статистики')).toHaveValue('student-desc');
  const dateSort = table.getByRole('button', { name: 'Сортировать: Сдача / версия', exact: true });
  await dateSort.click();
  await expect(dateSort.locator('..')).toHaveAttribute('aria-sort', 'ascending');
  await expect(table.locator('tbody tr').first().locator('time.org-date-full')).toHaveAttribute(
    'datetime',
    '2026-12-06T09:00:00.000Z',
  );
  await dateSort.click();
  await expect(dateSort.locator('..')).toHaveAttribute('aria-sort', 'descending');
  await expect(table.locator('tbody tr').first().locator('time.org-date-full')).toHaveAttribute(
    'datetime',
    '2026-12-08T11:32:00.000Z',
  );
  const workSort = table.getByRole('button', { name: 'Сортировать: Работа', exact: true });
  await workSort.click();
  await expect(table.locator('tbody tr').first()).toContainText('Архив с предупреждением');
  await workSort.click();
  await expect(table.locator('tbody tr').first()).toContainText('Чертёж учебного макета');
});

for (const width of [320, 768, 1024]) {
  test(`statistics at ${width}px keeps four intended columns and opens participant details with independent notes`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('./#/statistics');
    const table = page.getByRole('region', { name: 'Статистика по участникам' });
    await expect(table.getByRole('columnheader')).toHaveCount(4);
    for (const name of ['Ученик / группа', 'Работа', 'Сдача / версия', 'Решение']) {
      await expect(table.getByRole('button', { name: `Сортировать: ${name}`, exact: true })).toBeVisible();
    }
    const geometry = await table.evaluate((element) => ({
      width: element.clientWidth,
      content: element.scrollWidth,
      documentWidth: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(geometry.content).toBeLessThanOrEqual(geometry.width + 1);
    expect(geometry.documentWidth).toBeLessThanOrEqual(geometry.viewport);
    const trigger = table.getByRole('button', {
      name: 'Сведения об участнике: Ученик 02, Интерактивная карта',
      exact: true,
    });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const details = page.getByRole('region', { name: 'Сведения и комментарий участника', exact: true });
    await expect(page).toHaveURL(/\/statistics\?work=history&participant=student-2$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(details.getByText('Проект по истории', { exact: true })).toBeVisible();
    await expect(details.locator('time[datetime="2026-12-06T09:00:00.000Z"]')).toBeVisible();
    await expect(details.locator('time[datetime="2026-12-08T11:32:00.000Z"]')).toBeVisible();
    await details.getByLabel('Комментарий владельца').fill(`Личная заметка ${width}`);
    await details.getByRole('button', { name: 'Сохранить комментарий', exact: true }).click();
    await expect(details).toBeHidden();
    await expect(trigger).toBeFocused();
    const state = await savedState(page);
    const work = state.works.find((item) => item.id === 'history')!;
    expect(work.participantComments['student-2']).toBe(`Личная заметка ${width}`);
    expect(work.participantComments['student-1']).toBeUndefined();
    const firstAuthorRow = table
      .locator('tbody tr')
      .filter({ hasText: 'Интерактивная карта' })
      .filter({ hasText: 'Ученик 01' });
    await firstAuthorRow.locator('time.org-date-compact').click();
    await expect(details).toBeVisible();
    await expect(details.getByLabel('Комментарий владельца')).toHaveValue('');
    await details.getByLabel('Комментарий владельца').fill('Несохранённая заметка');
    await page.goBack();
    await expect(details).toBeHidden();
    expect(
      (await savedState(page)).works.find((work) => work.id === 'history')?.participantComments['student-1'],
    ).toBeUndefined();
    await page.goForward();
    await page.reload();
    await expect(details).toBeVisible();
    await expect(details.getByLabel('Комментарий владельца')).toHaveValue('');
    await expect(page.getByRole('heading', { name: 'Сведения об участнике', exact: true })).toBeFocused();
  });
}

test('participant details recover from an invalid or removed participant without creating a note', async ({
  page,
}) => {
  await page.goto('./#/statistics?work=history&participant=student-missing');
  await expect(page.getByRole('heading', { name: 'Запись участника недоступна', exact: true })).toBeVisible();
  await expect(page.getByLabel('Комментарий владельца')).toHaveCount(0);
  await page.getByRole('button', { name: 'К статистике', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Статистика по участникам' })).toBeVisible();
  expect((await savedState(page)).works.find((work) => work.id === 'history')?.participantComments).toEqual(
    {},
  );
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
    '/statistics?work=history&participant=student-2',
    '/statistics?work=history&participant=missing',
    '/teams/history?state=remove&member=student-2',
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
  await page.goto('./#/teams/history');
  await page.getByRole('button', { name: 'Закрыть присоединение', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Присоединение закрыто', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
