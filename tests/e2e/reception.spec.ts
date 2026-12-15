import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import { createSeed } from '../../src/data/seed';
import type { DemoState } from '../../src/data/schema';

const route = (page: Page, path: string) => page.goto(`/arhiv-demo/#${path}`);
const readState = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('arhiv-demo:v1') || 'null')) as Promise<DemoState>;
async function seedState(page: Page, state: DemoState, studentId?: string) {
  const student = state.students.find((item) => item.id === studentId);
  await page.addInitScript(
    ({ seed, student }) => {
      localStorage.setItem('arhiv-demo:v1', JSON.stringify(seed));
      if (student)
        sessionStorage.setItem(
          'arhiv-demo:student',
          JSON.stringify({
            assignmentId: 'history-project',
            studentId: student.id,
            login: student.login,
            code: student.code,
          }),
        );
    },
    { seed: state, student },
  );
}
async function newSubmission(page: Page, title: string) {
  await route(page, '/submit/history-project/new');
  await page.getByLabel('ФИО (вымышленное) *', { exact: true }).fill('Ученик Пример');
  await page.getByLabel('Учебная группа *', { exact: true }).selectOption('group-1');
  await page.getByLabel('Название работы *', { exact: true }).fill(title);
  await page.getByRole('button', { name: 'Использовать тестовый файл', exact: true }).click();
  await page.getByRole('button', { name: 'Отправить работу', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Работа отправлена', exact: true })).toBeVisible();
}

test('create a lasting assignment, save its permissions and open the student form', async ({ page }) => {
  await route(page, '/links');
  await page.getByRole('link', { name: 'Создать ссылку', exact: true }).click();
  await page.getByLabel('Название задания *', { exact: true }).fill('Демо-проект № 2');
  await page.getByLabel('Описание', { exact: true }).fill('Пример задания для проверки интерфейса.');
  await page.getByLabel('Тип сдачи', { exact: true }).selectOption('team');
  await page.getByLabel('Обновлять существующие работы', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Создать ссылку', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ссылка создана', exact: true })).toBeVisible();
  const url = await page.getByLabel('Адрес для сдачи', { exact: true }).inputValue();
  await route(page, '/links');
  await page.reload();
  await expect(page.getByRole('row').filter({ hasText: 'Демо-проект № 2' })).toContainText('Групповые');
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Демо-проект № 2', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Сдать новую работу/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Обновить существующую работу/ })).toHaveCount(0);
  await page.getByRole('link', { name: /Сдать новую работу/ }).click();
  await expect(page.getByRole('heading', { name: 'Создать групповую работу', exact: true })).toBeVisible();
  await expect(page.getByLabel('Формат сдачи', { exact: true })).toBeDisabled();
});

test('link actions support Escape, disable, reactivate and irreversible local revoke', async ({ page }) => {
  await route(page, '/links');
  const menu = page.getByRole('button', { name: 'Действия с заданием: Проект по истории', exact: true });
  await menu.click();
  await expect(page.getByRole('button', { name: 'Отключить приём', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(page.getByRole('button', { name: 'Отключить приём', exact: true })).toHaveCount(0);
  await menu.click();
  await page.getByRole('button', { name: 'Отключить приём', exact: true }).click();
  await route(page, '/submit/history-project');
  await expect(page.getByRole('heading', { name: 'Приём по ссылке закрыт', exact: true })).toBeVisible();
  await route(page, '/links');
  await page.getByRole('button', { name: 'Действия с заданием: Проект по истории', exact: true }).click();
  await page.getByRole('button', { name: 'Включить приём', exact: true }).click();
  await route(page, '/submit/history-project');
  await expect(page.getByRole('heading', { name: 'Проект по истории', exact: true })).toBeVisible();
  await route(page, '/links');
  await page.getByRole('button', { name: 'Действия с заданием: Проект по истории', exact: true }).click();
  await page.getByRole('button', { name: 'Отозвать ссылку', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Отозвать ссылку', exact: true }).click();
  await route(page, '/submit/history-project');
  await expect(page.getByText('Ссылка отозвана', { exact: true })).toBeVisible();
  const state = await readState(page);
  expect(state.assignments[0].status).toBe('revoked');
  expect(state.works).toHaveLength(16);
});

test('student submission validates fields, persists credentials, reaches inbox and can be approved', async ({
  page,
}) => {
  await route(page, '/submit/history-project/new');
  await page.getByRole('button', { name: 'Отправить работу', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(4);
  await newSubmission(page, 'Тест приёма работы');
  const login = await page.getByLabel('Ваш логин', { exact: true }).inputValue();
  expect(login).toMatch(/^demo-/);
  await page.getByRole('button', { name: 'Показать личный код', exact: true }).click();
  await expect(page.getByLabel('Личный код', { exact: true })).toHaveAttribute('type', 'text');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Сохранить данные доступа', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('ARHIV-demo-access.txt');
  const path = await download.path();
  expect(path).not.toBeNull();
  const text = await fs.readFile(path!, 'utf8');
  expect(text).toContain(login);
  expect(text).toContain('демонстрационные данные');
  await page.reload();
  await expect(page.getByLabel('Ваш логин', { exact: true })).toHaveValue(login);
  await page.getByRole('link', { name: 'К моей работе', exact: true }).click();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Загрузить новую версию', exact: true })).toBeVisible();
  await route(page, '/inbox');
  await page.getByRole('searchbox', { name: 'Поиск входящих работ', exact: true }).fill('Тест приёма работы');
  await page.getByRole('button', { name: 'Смоделировать проверку', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Тест приёма работы' })).toContainText(
    'Ожидает одобрения',
  );
  await page.getByRole('button', { name: 'Одобрить', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Подтвердить одобрение', exact: true }).click();
  const state = await readState(page);
  const work = state.works.find((item) => item.title === 'Тест приёма работы')!;
  expect(work.status).toBe('ready');
  expect(work.versions[0].status).toBe('ready');
  await route(page, `/submit/history-project/update?work=${work.id}`);
  await page.getByText('Мои версии (1)', { exact: true }).click();
  await expect(page.getByText('Одобрено', { exact: true })).toBeVisible();
});

test('an uploaded HTML document is stored only as metadata and never executes', async ({ page }) => {
  const externalRequests: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:4173/') && !request.url().startsWith('data:'))
      externalRequests.push(request.url());
  });
  await route(page, '/submit/history-project/new');
  await page.getByLabel('ФИО (вымышленное) *', { exact: true }).fill('Ученик HTML');
  await page.getByLabel('Учебная группа *', { exact: true }).selectOption('group-1');
  await page.getByLabel('Название работы *', { exact: true }).fill('HTML без исполнения');
  const payload =
    '<script>window.__arhivUploadExecuted=true</script><img src="https://example.com/should-not-load.png">';
  await page
    .getByLabel('Прикрепить тестовый файл', { exact: true })
    .setInputFiles({ name: 'unsafe.html', mimeType: 'text/html', buffer: Buffer.from(payload) });
  await expect(page.getByText('unsafe.html', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Отправить работу', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Работа отправлена', exact: true })).toBeVisible();
  const state = await readState(page);
  const work = state.works.find((item) => item.title === 'HTML без исполнения')!;
  expect(work.trustedDemo).toBe(false);
  expect(work.content).toBe('');
  expect(JSON.stringify(work)).not.toContain(payload);
  expect(work.versions[0].file?.digest).toMatch(/^[a-f0-9]{64}$/);
  expect(
    await page.evaluate(() => (window as unknown as Record<string, unknown>).__arhivUploadExecuted),
  ).toBeUndefined();
  await expect(page.locator('iframe,object,embed')).toHaveCount(0);
  expect(externalRequests).toEqual([]);
});

test('a submitted update preserves the approved version and duplicate bytes are rejected', async ({
  page,
}) => {
  await route(page, '/submit/history-project/update');
  await page.getByLabel('Ваш логин', { exact: true }).fill('demo-1');
  await page.getByLabel('Личный код доступа', { exact: true }).fill('WRONG');
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Проверьте логин');
  await page.getByRole('button', { name: 'Заполнить демодоступ', exact: true }).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByLabel('Ваша работа', { exact: true }).selectOption('history');
  await page.getByRole('button', { name: 'Использовать тестовое обновление', exact: true }).click();
  await page.getByLabel('Что изменилось', { exact: true }).fill('Уточнены источники.');
  await page.getByRole('button', { name: 'Отправить обновление', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Новая версия получена', exact: true })).toBeVisible();
  let state = await readState(page);
  let work = state.works.find((item) => item.id === 'history')!;
  expect(work.activeVersion).toBe('history-v2');
  expect(work.versions).toHaveLength(3);
  expect(work.versions.at(-1)?.status).toBe('checking');
  await page.getByRole('link', { name: 'К моей работе', exact: true }).click();
  await page.getByRole('button', { name: 'Использовать тестовое обновление', exact: true }).click();
  await page.getByRole('button', { name: 'Отправить обновление', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Этот файл уже был отправлен');
  state = await readState(page);
  work = state.works.find((item) => item.id === 'history')!;
  expect(work.versions).toHaveLength(3);
});

test('student cannot open another work by changing its identifier', async ({ page }) => {
  await seedState(page, createSeed(), 'student-1');
  await route(page, '/submit/history-project/update?work=city');
  await expect(page.getByRole('heading', { name: 'Работа недоступна', exact: true })).toBeVisible();
  await expect(page.getByText('Город и время', { exact: true })).toHaveCount(0);
  await expect(page.locator('input[type=file]')).toHaveCount(0);
});

test('revoked access and creator-only update policy hide the upload action', async ({ page }) => {
  const state = createSeed();
  state.works[0].updatePolicy = 'creator';
  await seedState(page, state, 'student-2');
  await route(page, '/submit/history-project/update?work=history');
  await expect(page.getByText('Обновляет только создатель команды', { exact: true })).toBeVisible();
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  // A separate browser context models a different student's revoked session.
  const context = await page
    .context()
    .browser()!
    .newContext({ baseURL: 'http://127.0.0.1:4173/arhiv-demo/' });
  const revokedPage = await context.newPage();
  const revoked = createSeed();
  revoked.students[0].revoked = true;
  await seedState(revokedPage, revoked, 'student-1');
  await route(revokedPage, '/submit/history-project/update');
  await expect(
    revokedPage.getByRole('heading', { name: 'Доступ больше не действует', exact: true }),
  ).toBeVisible();
  await expect(revokedPage.locator('input[type=file]')).toHaveCount(0);
  await context.close();
});

test('joining creates individual access but keeps a single shared work', async ({ page }) => {
  await route(page, '/submit/history-project/join?work=history');
  await page.getByLabel('ФИО (вымышленное) *', { exact: true }).fill('Участник Пример');
  await page.getByLabel('Учебная группа *', { exact: true }).selectOption('group-2');
  await page.getByRole('button', { name: 'Присоединиться', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Вы присоединились к команде', exact: true })).toBeVisible();
  const state = await readState(page);
  expect(state.works).toHaveLength(16);
  expect(state.works.find((work) => work.id === 'history')?.authors).toHaveLength(3);
  expect(state.students).toHaveLength(7);
  await expect(page.getByLabel('Ваш логин', { exact: true })).toHaveValue(/^demo-/);
  await expect(page.getByLabel('Приглашение в команду', { exact: true })).toHaveValue(/join\?work=history$/);
});

test('a closed team invitation cannot create a participant', async ({ page }) => {
  const state = createSeed();
  state.works[0].joinAllowed = false;
  await seedState(page, state);
  await route(page, '/submit/history-project/join?work=history');
  await expect(page.getByRole('heading', { name: 'Команда уже закрыта', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Присоединиться', exact: true })).toHaveCount(0);
  expect((await readState(page)).students).toHaveLength(6);
});

test('bulk approval leaves checking and blocked work untouched; quarantine repeat stays blocked', async ({
  page,
}) => {
  await route(page, '/inbox');
  await page.getByRole('checkbox', { name: 'Выбрать все входящие работы', exact: true }).check();
  await page.getByRole('button', { name: 'Одобрить выбранные (1)', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText(
    'Заблокированные и ещё не проверенные работы исключаются',
  );
  await page.getByRole('dialog').getByRole('button', { name: 'Подтвердить одобрение', exact: true }).click();
  let state = await readState(page);
  expect(state.works.find((work) => work.id === 'incoming-map')?.status).toBe('ready');
  expect(state.works.find((work) => work.id === 'incoming-pdf')?.status).toBe('checking');
  expect(state.works.find((work) => work.id === 'unsafe')?.status).toBe('blocked');
  await route(page, '/security/quarantine');
  await page.getByRole('button', { name: 'Повторить проверку', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Повторить сценарий', exact: true }).click();
  await expect(page.getByText('Заблокировано', { exact: true })).toBeVisible();
  state = await readState(page);
  expect(state.works.find((work) => work.id === 'unsafe')?.status).toBe('blocked');
  await route(page, '/security/report/unsafe');
  await expect(page.getByRole('button', { name: 'Одобрить работу', exact: true })).toHaveCount(0);
});

test('inbox rejection records a reason and trash can be undone', async ({ page }) => {
  await route(page, '/inbox');
  await page.getByRole('button', { name: 'Действия с работой: Карта торговых путей', exact: true }).click();
  await page.getByRole('button', { name: 'Отклонить', exact: true }).click();
  await page.getByLabel('Причина отклонения', { exact: true }).fill('Добавьте список источников.');
  await page.getByRole('dialog').getByRole('button', { name: 'Отклонить работу', exact: true }).click();
  await page.getByLabel('Статус входящих работ', { exact: true }).selectOption('rejected');
  await expect(page.getByRole('row').filter({ hasText: 'Карта торговых путей' })).toContainText('Отклонено');
  await page.getByRole('checkbox', { name: 'Выбрать Карта торговых путей', exact: true }).check();
  await page.getByRole('button', { name: 'В корзину (1)', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'В корзину', exact: true }).click();
  await page.getByRole('button', { name: 'Отменить', exact: true }).click();
  const work = (await readState(page)).works.find((item) => item.id === 'incoming-map')!;
  expect(work.deletedAt).toBeNull();
  expect(work.comment).toContain('Добавьте список источников.');
  expect(work.status).toBe('rejected');
});

test('security report downloads an explicit demo result and events open details', async ({ page }) => {
  await route(page, '/security/report/incoming-map');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать демоотчёт', exact: true }).click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(await fs.readFile(path!, 'utf8')).toContain('Реальный анализ файла не выполнялся.');
  await route(page, '/security/events');
  await page.getByLabel('Уровень события', { exact: true }).selectOption('warning');
  await expect(page.getByRole('row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Подробнее', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Файл не загружался и не запускался.');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('assignment editing changes permissions; deletion preserves works and supports Undo', async ({
  page,
}) => {
  await route(page, '/assignments');
  await page.getByRole('link', { name: 'Проект по истории', exact: true }).click();
  await page.getByLabel('Название задания *', { exact: true }).fill('Проект с обновлёнными условиями');
  await page.getByLabel('Сдавать новые работы', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Сохранить изменения', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Проект с обновлёнными условиями' })).toBeVisible();
  await route(page, '/submit/history-project');
  await expect(page.getByRole('link', { name: /Сдать новую работу/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Обновить существующую работу/ })).toBeVisible();
  const before = await readState(page);
  await route(page, '/assignments');
  await page
    .getByRole('button', { name: 'Действия с заданием: Проект с обновлёнными условиями', exact: true })
    .click();
  await page.getByRole('button', { name: 'Удалить задание', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Все работы и версии останутся');
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить задание', exact: true }).click();
  const deleted = await readState(page);
  expect(deleted.assignments.some((assignment) => assignment.id === 'history-project')).toBe(false);
  expect(deleted.works).toHaveLength(before.works.length);
  expect(deleted.works.find((work) => work.id === 'history')?.versions).toEqual(
    before.works.find((work) => work.id === 'history')?.versions,
  );
  expect(deleted.works.find((work) => work.id === 'history')?.assignmentId).toBe('');
  await page.getByRole('button', { name: 'Отменить', exact: true }).click();
  const restored = await readState(page);
  expect(restored.assignments.find((assignment) => assignment.id === 'history-project')?.newAllowed).toBe(
    false,
  );
  expect(restored.works.find((work) => work.id === 'history')?.assignmentId).toBe('history-project');
  await page.reload();
  await expect(page.getByRole('row').filter({ hasText: 'Проект с обновлёнными условиями' })).toBeVisible();
});

test('a new team receives an invitation and inherits the assignment update policy', async ({ page }) => {
  const state = createSeed();
  state.assignments[0].mode = 'team';
  state.assignments[0].updatePolicy = 'creator';
  await seedState(page, state);
  await route(page, '/submit/history-project/new');
  await expect(page.getByRole('heading', { name: 'Создать групповую работу', exact: true })).toBeVisible();
  await page.getByLabel('ФИО (вымышленное) *', { exact: true }).fill('Создатель Пример');
  await page.getByLabel('Учебная группа *', { exact: true }).selectOption('group-3');
  await page.getByLabel('Название работы *', { exact: true }).fill('Новая демонстрационная команда');
  await page.getByRole('button', { name: 'Использовать тестовый файл', exact: true }).click();
  await page.getByRole('button', { name: 'Создать групповую работу', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Групповая работа создана', exact: true })).toBeVisible();
  const saved = await readState(page);
  const work = saved.works.find((item) => item.title === 'Новая демонстрационная команда')!;
  expect(work.team).toBe(true);
  expect(work.authors).toHaveLength(1);
  expect(work.updatePolicy).toBe('creator');
  expect(work.status).toBe('checking');
  expect(saved.works).toHaveLength(17);
  await expect(page.getByLabel('Приглашение в команду', { exact: true })).toHaveValue(
    new RegExp(`join\\?work=${work.id}$`),
  );
  await page.getByRole('link', { name: 'К моей работе', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Загрузить новую версию', exact: true })).toBeVisible();
  await expect(page.getByText('Новая демонстрационная команда', { exact: true })).toBeVisible();
});
