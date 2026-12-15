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
async function chooseFile(page: Page, name = 'demo-project.zip', content = 'ARHIV example content') {
  await page.getByLabel('Прикрепить тестовый файл', { exact: true }).setInputFiles({
    name,
    mimeType: 'application/zip',
    buffer: Buffer.from(content),
  });
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}
async function newSubmission(page: Page, title: string) {
  await route(page, '/submit/history-project/new');
  await page.getByLabel('ФИО (вымышленное) *', { exact: true }).fill('Ученик Пример');
  await page.getByLabel('Учебная группа *', { exact: true }).selectOption('group-1');
  await page.getByLabel('Название работы *', { exact: true }).fill(title);
  await chooseFile(page);
  await page.getByRole('button', { name: 'Отправить работу', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Работа отправлена', exact: true })).toBeVisible();
}
async function reopenStudentWork(
  page: Page,
  credentials: { login?: string; code?: string; workId?: string } = {},
) {
  const done = page.getByRole('link', { name: 'Готово', exact: true });
  if (await done.count()) await done.click();
  else await page.getByRole('link', { name: 'ARHIV — к заданию', exact: true }).click();
  await page.getByRole('link', { name: /Обновить существующую работу/ }).click();
  await expect(page.getByLabel('Ваш логин', { exact: true })).toBeVisible();
  await page.getByLabel('Ваш логин', { exact: true }).fill(credentials.login || 'demo-1');
  await page.getByLabel('Личный код доступа', { exact: true }).fill(credentials.code || 'DEMO-2026');
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  if (credentials.workId && (await page.getByLabel('Ваша работа', { exact: true }).count()))
    await page.getByLabel('Ваша работа', { exact: true }).selectOption(credentials.workId);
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
  await expect(page.getByRole('heading', { name: 'Ссылка отключена', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ссылка отключена', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Включить приём', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Проект по истории' })).toContainText('Активна');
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
  const code = await page.getByLabel('Личный код', { exact: true }).inputValue();
  expect(login).toMatch(/^demo-/);
  await page.getByRole('button', { name: 'Показать личный код', exact: true }).click();
  await expect(page.getByLabel('Личный код', { exact: true })).toHaveAttribute('type', 'text');
  const credentialsNoticeBox = await page
    .getByText('Не используйте здесь настоящие пароли', { exact: true })
    .boundingBox();
  const saveButtonBox = await page
    .getByRole('button', { name: 'Сохранить данные доступа', exact: true })
    .boundingBox();
  expect(credentialsNoticeBox!.y + credentialsNoticeBox!.height).toBeLessThan(saveButtonBox!.y);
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
  await reopenStudentWork(page, { login, code });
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
  await expect(page.getByText('Тест приёма работы', { exact: true })).toBeVisible();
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
  await expect(page.getByRole('heading', { name: 'Не удалось войти', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Попробовать снова', exact: true }).click();
  await expect(page.getByLabel('Ваш логин', { exact: true })).toHaveValue('demo-1');
  await page.getByLabel('Личный код доступа', { exact: true }).fill('DEMO-2026');
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByLabel('Ваша работа', { exact: true }).selectOption('history');
  await chooseFile(page, 'demo-project-v2.zip', 'ARHIV changed content');
  await page.getByLabel('Что изменилось', { exact: true }).fill('Уточнены источники.');
  await page.getByRole('button', { name: 'Отправить обновление', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Новая версия получена', exact: true })).toBeVisible();
  let state = await readState(page);
  let work = state.works.find((item) => item.id === 'history')!;
  expect(work.activeVersion).toBe('history-v2');
  expect(work.versions).toHaveLength(3);
  expect(work.versions.at(-1)?.status).toBe('checking');
  await expect(page.getByRole('link', { name: 'Готово', exact: true })).toBeVisible();
  await reopenStudentWork(page, { workId: 'history' });
  await chooseFile(page, 'demo-project-v2.zip', 'ARHIV changed content');
  await page.getByRole('button', { name: 'Отправить обновление', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Этот файл уже был отправлен');
  await expect(page.getByRole('heading', { name: 'Этот файл уже был отправлен', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Этот файл уже был отправлен', exact: true })).toBeFocused();
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  state = await readState(page);
  work = state.works.find((item) => item.id === 'history')!;
  expect(work.versions).toHaveLength(3);
  await page.getByRole('button', { name: 'Выбрать другой файл', exact: true }).click();
  await chooseFile(page, 'demo-project-v3.zip', 'ARHIV revised again');
  await page.getByRole('button', { name: 'Отправить обновление', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Новая версия получена', exact: true })).toBeVisible();
  state = await readState(page);
  expect(state.works.find((item) => item.id === 'history')?.versions).toHaveLength(4);
  expect(state.works.find((item) => item.id === 'history')?.activeVersion).toBe('history-v2');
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
  await expect(page.getByLabel('Приглашение в команду', { exact: true })).toHaveCount(0);
  // The URL describes the success screen; it does not grant the creator's invitation action.
  await route(page, '/submit/history-project/success?work=history&outcome=team');
  await expect(page.getByRole('heading', { name: 'Групповая работа создана', exact: true })).toBeVisible();
  await expect(page.getByLabel('Приглашение в команду', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Скопировать приглашение', exact: true })).toHaveCount(0);
  expect((await readState(page)).works).toEqual(state.works);
});

test('a closed team invitation cannot create a participant', async ({ page }) => {
  const state = createSeed();
  state.works[0].joinAllowed = false;
  await seedState(page, state);
  await route(page, '/submit/history-project/join?work=history');
  await expect(page.getByRole('heading', { name: 'Команда закрыта', exact: true })).toBeVisible();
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
  await expect(page.getByRole('table').getByText('Заблокировано', { exact: true })).toBeVisible();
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
  state.settings.notifyNew = false;
  await seedState(page, state);
  await route(page, '/submit/history-project/new');
  await expect(page.getByRole('heading', { name: 'Создать групповую работу', exact: true })).toBeVisible();
  await page.getByLabel('ФИО (вымышленное) *', { exact: true }).fill('Создатель Пример');
  await page.getByLabel('Учебная группа *', { exact: true }).selectOption('group-3');
  await page.getByLabel('Название работы *', { exact: true }).fill('Новая демонстрационная команда');
  await chooseFile(page);
  await page.getByRole('button', { name: 'Создать групповую работу', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Групповая работа создана', exact: true })).toBeVisible();
  const saved = await readState(page);
  const work = saved.works.find((item) => item.title === 'Новая демонстрационная команда')!;
  expect(work.team).toBe(true);
  expect(work.authors).toHaveLength(1);
  expect(work.updatePolicy).toBe('creator');
  expect(work.status).toBe('checking');
  expect(saved.works).toHaveLength(17);
  expect(saved.notifications).toEqual(state.notifications);
  await expect(page.getByLabel('Приглашение в команду', { exact: true })).toHaveValue(
    new RegExp(`join\\?work=${work.id}$`),
  );
  const invitationBox = await page.getByLabel('Приглашение в команду', { exact: true }).boundingBox();
  const loginBox = await page.getByLabel('Ваш логин', { exact: true }).boundingBox();
  expect(invitationBox!.y).toBeLessThan(loginBox!.y);
  const saveButtonBox = await page
    .getByRole('button', { name: 'Сохранить данные доступа', exact: true })
    .boundingBox();
  const credentialsNoticeBox = await page
    .getByText('Не используйте здесь настоящие пароли', { exact: true })
    .boundingBox();
  expect(saveButtonBox!.y + saveButtonBox!.height).toBeLessThan(credentialsNoticeBox!.y);
  await reopenStudentWork(page, {
    login: await page.getByLabel('Ваш логин', { exact: true }).inputValue(),
    code: await page.getByLabel('Личный код', { exact: true }).inputValue(),
  });
  await expect(page.getByRole('heading', { name: 'Загрузить новую версию', exact: true })).toBeVisible();
  await expect(page.getByText('Новая демонстрационная команда', { exact: true })).toBeVisible();
});

test('assignment menu supports arrow navigation, Home, End and Escape without changing data', async ({
  page,
}) => {
  const seed = createSeed();
  await seedState(page, seed);
  await route(page, '/links');
  const trigger = page.getByRole('button', { name: 'Действия с заданием: Проект по истории', exact: true });
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('link', { name: 'Редактировать', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Отключить приём', exact: true })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('button', { name: 'Удалить задание', exact: true })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.getByRole('link', { name: 'Редактировать', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect((await readState(page)).assignments).toEqual(seed.assignments);
});

test('cancelled first submission preserves the form and creates no work, participant or notification', async ({
  page,
}) => {
  const seed = createSeed();
  await seedState(page, seed);
  await page.clock.install({ time: new Date('2026-12-15T10:00:00Z') });
  await route(page, '/submit/history-project/new');
  await page.clock.pauseAt(new Date('2026-12-15T11:00:00Z'));
  await page.getByLabel('ФИО (вымышленное) *', { exact: true }).fill('Ученик Отмена');
  await page.getByLabel('Учебная группа *', { exact: true }).selectOption('group-2');
  await page.getByLabel('Название работы *', { exact: true }).fill('Сохранённая форма');
  await page.getByLabel('Тип работы', { exact: true }).selectOption('presentation');
  await chooseFile(page);
  await expect(page.getByLabel('Тип работы', { exact: true })).toHaveValue('presentation');
  await page.getByLabel('Комментарий к работе', { exact: true }).fill('Комментарий после отмены.');
  await page.getByRole('button', { name: 'Отправить работу', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Отправляем работу', exact: true })).toBeVisible();
  await page.clock.runFor(240);
  const progress = page.getByRole('progressbar', { name: 'Сохранение демонстрационной работы', exact: true });
  expect(Number(await progress.getAttribute('value'))).toBeGreaterThan(0);
  expect(Number(await progress.getAttribute('value'))).toBeLessThan(100);
  const progressBox = await progress.boundingBox();
  const progressTextBox = await page.getByText(/Подготавливаем локальную запись…/).boundingBox();
  expect(progressTextBox!.y + progressTextBox!.height).toBeLessThan(progressBox!.y);
  const progressPanelBox = await page.getByRole('status').filter({ has: progress }).boundingBox();
  const cancelButtonBox = await page.getByRole('button', { name: 'Отменить', exact: true }).boundingBox();
  expect(cancelButtonBox!.y + cancelButtonBox!.height).toBeLessThan(
    progressPanelBox!.y + progressPanelBox!.height,
  );
  expect(cancelButtonBox!.x).toBeGreaterThan(progressPanelBox!.x);
  await page.getByRole('button', { name: 'Отменить', exact: true }).click();
  await page.clock.runFor(1000);
  await expect(page.getByLabel('Название работы *', { exact: true })).toHaveValue('Сохранённая форма');
  await expect(page.getByLabel('Учебная группа *', { exact: true })).toHaveValue('group-2');
  await expect(page.getByLabel('Комментарий к работе', { exact: true })).toHaveValue(
    'Комментарий после отмены.',
  );
  await expect(page.getByText('demo-project.zip', { exact: true })).toBeVisible();
  const cancelled = await readState(page);
  expect(cancelled.works).toEqual(seed.works);
  expect(cancelled.students).toEqual(seed.students);
  expect(cancelled.notifications).toEqual(seed.notifications);
  await page.getByRole('button', { name: 'Отправить работу', exact: true }).click();
  await page.clock.runFor(1000);
  await expect(page.getByRole('heading', { name: 'Работа отправлена', exact: true })).toBeVisible();
  const submitted = await readState(page);
  expect(submitted.works.filter((work) => work.title === 'Сохранённая форма')).toHaveLength(1);
  expect(submitted.works.find((work) => work.title === 'Сохранённая форма')?.type).toBe('presentation');
  expect(submitted.students).toHaveLength(seed.students.length + 1);
  expect(submitted.notifications).toHaveLength(seed.notifications.length + 1);
});

test('file-read failure has its own screen and retry restores entered student fields', async ({ page }) => {
  const seed = createSeed();
  await seedState(page, seed);
  await route(page, '/submit/history-project/new');
  await page.getByLabel('ФИО (вымышленное) *', { exact: true }).fill('Ученик Повтор');
  await page.getByLabel('Учебная группа *', { exact: true }).selectOption('group-1');
  await page.getByLabel('Название работы *', { exact: true }).fill('После ошибки файла');
  await page.getByLabel('Прикрепить тестовый файл', { exact: true }).setInputFiles({
    name: 'oversized.zip',
    mimeType: 'application/zip',
    buffer: Buffer.alloc(20 * 1024 * 1024 + 1),
  });
  await expect(page.getByRole('heading', { name: 'Не удалось загрузить файл', exact: true })).toBeFocused();
  await expect(page.getByRole('alert')).toContainText('до 20 МБ');
  await expect(page.getByLabel('Название работы *', { exact: true })).toHaveCount(0);
  expect((await readState(page)).works).toEqual(seed.works);
  await page.getByRole('button', { name: 'Повторить', exact: true }).click();
  await expect(page.getByLabel('ФИО (вымышленное) *', { exact: true })).toHaveValue('Ученик Повтор');
  await expect(page.getByLabel('Название работы *', { exact: true })).toHaveValue('После ошибки файла');
  await chooseFile(page, 'small.zip', 'Safe file after retry');
  await page.getByRole('button', { name: 'Отправить работу', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Работа отправлена', exact: true })).toBeVisible();
  const saved = await readState(page);
  expect(saved.works).toHaveLength(seed.works.length + 1);
  expect(saved.works.find((work) => work.title === 'После ошибки файла')?.versions[0].file?.name).toBe(
    'small.zip',
  );
});

test('closed updates are disclosed before login and do not expose an upload control', async ({ page }) => {
  const state = createSeed();
  state.assignments[0].updatesAllowed = false;
  await seedState(page, state);
  await route(page, '/submit/history-project/update');
  await expect(page.getByRole('heading', { name: 'Обновления закрыты', exact: true })).toBeVisible();
  await expect(page.getByLabel('Ваш логин', { exact: true })).toHaveCount(0);
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  await page.getByRole('link', { name: 'Вернуться к заданию', exact: true }).click();
  await expect(page.getByRole('link', { name: /Обновить существующую работу/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Сдать новую работу/ })).toBeVisible();
});

test('cancelling an update preserves its file and note without adding a version', async ({ page }) => {
  const seed = createSeed();
  await seedState(page, seed, 'student-1');
  await page.clock.install({ time: new Date('2026-12-15T10:00:00Z') });
  await route(page, '/submit/history-project/update?work=history');
  await page.clock.pauseAt(new Date('2026-12-15T11:00:00Z'));
  await chooseFile(page, 'revised.zip', 'Changes can be cancelled');
  await page.getByLabel('Что изменилось', { exact: true }).fill('Не потерять это пояснение.');
  await page.getByRole('button', { name: 'Отправить обновление', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Отправляем новую версию', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Отменить', exact: true }).click();
  await page.clock.runFor(1000);
  await expect(page.getByText('revised.zip', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Что изменилось', { exact: true })).toHaveValue('Не потерять это пояснение.');
  expect((await readState(page)).works.find((work) => work.id === 'history')?.versions).toEqual(
    seed.works[0].versions,
  );
  await page.getByRole('button', { name: 'Отправить обновление', exact: true }).click();
  await page.clock.runFor(1000);
  await expect(page.getByRole('heading', { name: 'Новая версия получена', exact: true })).toBeVisible();
  const work = (await readState(page)).works.find((item) => item.id === 'history')!;
  expect(work.versions).toHaveLength(3);
  expect(work.versions.at(-1)?.note).toBe('Не потерять это пояснение.');
  expect(work.activeVersion).toBe('history-v2');
});

test('repeating the demonstration check keeps the approved version publicly available', async ({ page }) => {
  const seed = createSeed();
  await seedState(page, seed);
  await route(page, '/security/report/history');
  await page.getByRole('button', { name: 'Повторить демонстрацию проверки', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Повторить демонстрацию проверки', exact: true }),
  ).toBeEnabled();
  const work = (await readState(page)).works.find((item) => item.id === 'history')!;
  expect(work.status).toBe('ready');
  expect(work.versions).toEqual(seed.works[0].versions);
  expect(work.activeVersion).toBe('history-v2');
  await page.getByRole('link', { name: 'Карточка работы', exact: true }).click();
  await page.getByRole('link', { name: 'Открыть сайт', exact: true }).click();
  await expect(page.getByRole('heading').first()).toBeVisible();
  await expect(page.getByText('Демонстрация недоступна', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Российская империя', { exact: false }).first()).toBeVisible();
});

for (const status of ['uploading', 'queued', 'error'] as const) {
  test(`inbox ${status} progresses through a demonstrated check before approval`, async ({ page }) => {
    const seed = createSeed();
    const work = seed.works.find((item) => item.id === 'incoming-map')!;
    work.status = status;
    work.versions.at(-1)!.status = status;
    await seedState(page, seed);
    await page.clock.install({ time: new Date('2026-12-15T10:00:00Z') });
    await route(page, '/inbox');
    await page.clock.pauseAt(new Date('2026-12-15T11:00:00Z'));
    await page.getByRole('searchbox', { name: 'Поиск входящих работ', exact: true }).fill(work.title);
    await expect(page.getByRole('button', { name: 'Одобрить', exact: true })).toHaveCount(0);
    await page
      .getByRole('button', {
        name:
          status === 'error'
            ? 'Повторить обработку (демо)'
            : status === 'queued'
              ? 'Начать проверку (демо)'
              : 'Завершить загрузку (демо)',
        exact: true,
      })
      .click();
    await expect(page.getByRole('row').filter({ hasText: work.title })).toContainText('Проверяется');
    await expect(page.getByRole('button', { name: 'Демонстрация…', exact: true })).toBeDisabled();
    await page.clock.runFor(1000);
    await expect(page.getByRole('row').filter({ hasText: work.title })).toContainText('Ожидает одобрения');
    await page.getByRole('button', { name: 'Одобрить', exact: true }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Подтвердить одобрение', exact: true })
      .click();
    expect((await readState(page)).works.find((item) => item.id === work.id)?.versions.at(-1)?.status).toBe(
      'ready',
    );
  });
}

test('a stale rejection dialog cannot reject a version already approved in another tab', async ({ page }) => {
  await route(page, '/inbox');
  await page.getByRole('button', { name: 'Действия с работой: Карта торговых путей', exact: true }).click();
  await page.getByRole('button', { name: 'Отклонить', exact: true }).click();
  const changed = createSeed();
  const work = changed.works.find((item) => item.id === 'incoming-map')!;
  work.status = 'ready';
  work.versions.at(-1)!.status = 'ready';
  await page.evaluate((state) => {
    const value = JSON.stringify(state);
    localStorage.setItem('arhiv-demo:v1', value);
    window.dispatchEvent(new StorageEvent('storage', { key: 'arhiv-demo:v1', newValue: value }));
  }, changed);
  await page.getByRole('dialog').getByRole('button', { name: 'Отклонить работу', exact: true }).click();
  await expect(
    page.getByText('Состояние работы изменилось. Отклонить можно только поступления, ожидающие решения.', {
      exact: true,
    }),
  ).toBeVisible();
  const saved = (await readState(page)).works.find((item) => item.id === 'incoming-map')!;
  expect(saved.status).toBe('ready');
  expect(saved.versions.at(-1)?.status).toBe('ready');
});

test('mobile reception cards retain selection, moderation, quarantine and link-menu actions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await route(page, '/inbox');
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Входящие работы', exact: true })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Выбрать все входящие работы', exact: true }).check();
  await page.getByRole('button', { name: 'Одобрить выбранные (1)', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Подтвердить одобрение', exact: true }).click();
  const approved = await readState(page);
  expect(approved.works.find((work) => work.id === 'incoming-map')?.status).toBe('ready');
  expect(approved.works.find((work) => work.id === 'unsafe')?.status).toBe('blocked');
  await route(page, '/security/quarantine');
  await expect(page.getByRole('table')).toHaveCount(0);
  await page.getByRole('button', { name: 'Повторить проверку', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Повторить сценарий', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Карантин', exact: true })).toContainText('Заблокировано');
  await route(page, '/links');
  await page.getByRole('button', { name: 'Действия с заданием: Проект по истории', exact: true }).click();
  const panel = page.getByRole('group', { name: 'Действия с заданием: Проект по истории', exact: true });
  const box = await panel.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: 'Отключить приём', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ссылка отключена', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Ссылки для сдачи', exact: true }).last().click();
  await expect(
    page
      .getByRole('list', { name: 'Ссылки для сдачи', exact: true })
      .getByRole('listitem')
      .filter({ hasText: 'Проект по истории' }),
  ).toContainText('Отключена');
  await page.setViewportSize({ width: 320, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('student copy actions show both success and denied-clipboard feedback outside the owner shell', async ({
  page,
}) => {
  await seedState(page, createSeed(), 'student-1');
  await page.addInitScript(() => {
    const testWindow = window as unknown as { clipboardDenied?: boolean; lastCopiedValue?: string };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          if (testWindow.clipboardDenied) throw new DOMException('Denied by test', 'NotAllowedError');
          testWindow.lastCopiedValue = value;
        },
      },
    });
    document.execCommand = () => false;
  });
  await route(page, '/submit/history-project/success?work=history&outcome=team');
  await page.getByRole('button', { name: 'Скопировать логин', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Логин скопирован.');
  expect(await page.evaluate(() => (window as unknown as { lastCopiedValue?: string }).lastCopiedValue)).toBe(
    'demo-1',
  );
  await page.evaluate(() => {
    (window as unknown as { clipboardDenied?: boolean }).clipboardDenied = true;
  });
  const copyCode = page.getByRole('button', { name: 'Скопировать личный код', exact: true });
  await copyCode.click();
  await expect(page.getByRole('status')).toContainText(
    'Браузер не разрешил копирование. Выделите текст и скопируйте вручную.',
  );
  await expect(page.getByLabel('Личный код', { exact: true })).toHaveValue('DEMO-2026');
  await expect(copyCode).toBeFocused();
  await expect(page.locator('textarea')).toHaveCount(0);
  await expect(page.getByRole('navigation')).toHaveCount(0);
});

test('returning to the assignment ends only the student demo session and asks for the code again', async ({
  page,
}) => {
  const seed = createSeed();
  await seedState(page, seed, 'student-1');
  await page.addInitScript(() => {
    sessionStorage.setItem('arhiv-demo:owner', 'owner-session-marker');
  });
  await route(page, '/submit/history-project/update?work=history');
  await expect(page.getByRole('heading', { name: 'Загрузить новую версию', exact: true })).toBeVisible();
  await expect(page.getByText('Мои версии', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Выйти', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'ARHIV — к заданию', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Проект по истории', exact: true })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('arhiv-demo:student'))).toBeNull();
  expect(await page.evaluate(() => sessionStorage.getItem('arhiv-demo:owner'))).toBe('owner-session-marker');
  const after = await readState(page);
  expect(after.works).toEqual(seed.works);
  expect(after.students).toEqual(seed.students);
  await page.getByRole('link', { name: /Обновить существующую работу/ }).click();
  await expect(page.getByRole('heading', { name: 'Обновить работу', exact: true })).toBeVisible();
  await expect(page.getByLabel('Ваш логин', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Личный код доступа', { exact: true })).toHaveValue('');
  await page.getByLabel('Ваш логин', { exact: true }).fill('demo-1');
  await page.getByLabel('Личный код доступа', { exact: true }).fill('DEMO-2026');
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Загрузить новую версию', exact: true })).toBeVisible();
});

test('blocked sessionStorage still shows the newly issued demo credentials until the assignment is left', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'arhiv-demo:student') throw new DOMException('Denied by test', 'SecurityError');
      original.call(this, key, value);
    };
  });
  await newSubmission(page, 'Сдача без sessionStorage');
  await expect(page.getByLabel('Ваш логин', { exact: true })).toHaveValue(/^demo-/);
  const code = await page.getByLabel('Личный код', { exact: true }).inputValue();
  expect(code).toMatch(/^DEMO-/);
  const saved = await readState(page);
  expect(saved.works.some((work) => work.title === 'Сдача без sessionStorage')).toBe(true);
  await page.getByRole('link', { name: 'ARHIV — к заданию', exact: true }).click();
  await page.getByRole('link', { name: /Обновить существующую работу/ }).click();
  await expect(page.getByRole('heading', { name: 'Обновить работу', exact: true })).toBeVisible();
  expect((await readState(page)).students.some((student) => student.code === code)).toBe(true);
});
