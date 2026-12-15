import { expect, test, type Page } from '@playwright/test';
import { createSeed } from '../../src/data/seed';
import type { DemoState } from '../../src/data/schema';

const storageKey = 'arhiv-demo:v1';
const browserErrors = new WeakMap<Page, string[]>();
const externalRequests = new WeakMap<Page, string[]>();

async function open(page: Page, path: string, title?: string) {
  await page.goto('./#' + path);
  if (title) await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
}

async function state(page: Page): Promise<DemoState> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), storageKey);
}

async function replaceState(page: Page, data: DemoState) {
  await page.evaluate(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), {
    key: storageKey,
    data,
  });
  await page.reload();
}

async function startRun(page: Page, environment = 'python') {
  await open(page, '/runtime/start/webapp', 'Запустить демонстрацию');
  await page.getByLabel('Среда исполнения', { exact: true }).selectOption(environment);
  await page.getByRole('button', { name: 'Запустить демонстрацию', exact: true }).click();
  await expect(page).toHaveURL(/#\/runtime\/session\/run-/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Демонстрация веб-приложения', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.runtime-status-line time')).not.toHaveText('15:01');
  return page.url().split('/runtime/session/')[1];
}

test.beforeEach(async ({ page }) => {
  browserErrors.set(page, []);
  externalRequests.set(page, []);
  page.on('pageerror', (error) => browserErrors.get(page)!.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.get(page)!.push(message.text());
  });
  page.on('request', (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && !url.startsWith('http://127.0.0.1:4173/'))
      externalRequests.get(page)!.push(url);
  });
  await page.addInitScript(
    ({ key, seed }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(seed));
    },
    { key: storageKey, seed: createSeed() },
  );
});

test.afterEach(async ({ page }) => {
  expect(browserErrors.get(page), 'No page errors or console errors').toEqual([]);
  expect(externalRequests.get(page), 'Frontend demo makes no external API requests').toEqual([]);
});

test('monitoring uses prepared snapshots and opens the event journal', async ({ page }) => {
  await open(page, '/system/monitor', 'Состояние системы');
  await expect(page.getByText('Демонстрационные показатели.', { exact: false })).toBeVisible();
  const cpu = page.locator('.metric-card').first();
  await expect(cpu).toContainText('18%');
  await page.getByRole('button', { name: 'Обновить', exact: true }).click();
  await expect(cpu).toContainText('24%');
  await page.getByRole('button', { name: 'Обновить', exact: true }).click();
  await expect(cpu).toContainText('14%');
  await expect(page.getByRole('img', { name: /История нагрузки CPU/ })).toBeVisible();
  expect((await state(page)).events[0].title).toBe('Обновлён пример системных показателей');
  await page.locator('main').getByRole('link', { name: 'Журнал событий', exact: true }).click();
  await expect(page).toHaveURL(/#\/security\/events$/);
});

test('storage scenario persists and is reflected in monitoring', async ({ page }) => {
  await open(page, '/system/storage', 'Хранилище');
  await expect(page.getByRole('heading', { name: 'Занято 12,4 ГБ из 40 ГБ' })).toBeVisible();
  await page.getByLabel('Недостаточно места для новых работ', { exact: true }).check();
  await expect(page.getByText('Новая загрузка не принята', { exact: true })).toBeVisible();
  expect((await state(page)).settings.lowStorage).toBe(true);
  await page.reload();
  await expect(page.getByLabel('Недостаточно места для новых работ', { exact: true })).toBeChecked();
  await open(page, '/system/monitor', 'Состояние системы');
  await expect(page.locator('.metric-card').nth(2)).toContainText('92%');
  await expect(page.getByText('Внимание: свободно менее 10%', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Открыть хранилище', exact: true }).click();
  await page.getByLabel('Недостаточно места для новых работ', { exact: true }).uncheck();
  await expect(page.getByRole('heading', { name: 'Занято 12,4 ГБ из 40 ГБ' })).toBeVisible();
});

test('integration checks and connection are explicitly simulated and persisted', async ({ page }) => {
  await open(page, '/system/integrations', 'Интеграции');
  const clam = page
    .locator('.integration-list > li')
    .filter({ has: page.getByRole('heading', { name: 'ClamAV', exact: true }) });
  await clam.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.getByText('ClamAV: пример успешного ответа', { exact: true })).toBeVisible();
  const giga = page
    .locator('.integration-list > li')
    .filter({ has: page.getByRole('heading', { name: 'GigaChat API', exact: true }) });
  await giga.getByRole('button', { name: 'Подключить', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Подключение GigaChat' });
  await expect(dialog.getByText('Только пример подключения', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Включить демосценарий', exact: true }).click();
  await expect(giga).toContainText('Подключено · демо');
  await page.reload();
  await expect(giga).toContainText('Подключено · демо');
  expect((await state(page)).events.some((e) => e.title === 'Подключение GigaChat · демо')).toBe(true);
});

test('notifications open, return focus and persist their read state', async ({ page }) => {
  await open(page, '/system/notifications', 'Уведомления');
  const trigger = page.getByRole('button', { name: /Новая работа ожидает одобрения/ });
  await trigger.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(trigger).toBeFocused();
  expect((await state(page)).notifications.find((n) => n.id === 'notice-1')?.read).toBe(true);
  await page.getByRole('button', { name: /Прочитать все/ }).click();
  await expect(page.getByRole('button', { name: 'Прочитать все', exact: true })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Прочитать все', exact: true })).toBeDisabled();
  expect((await state(page)).notifications.every((n) => n.read)).toBe(true);
});

test('owner name is validated and survives reload', async ({ page }) => {
  await open(page, '/system/settings', 'Настройки');
  await page.getByLabel('Имя владельца', { exact: true }).fill(' ');
  await page.getByRole('button', { name: 'Сохранить изменения', exact: true }).click();
  await expect(page.getByText('Введите имя владельца.', { exact: true })).toBeVisible();
  await page.getByLabel('Имя владельца', { exact: true }).fill('Демо-преподаватель');
  await page.getByRole('button', { name: 'Сохранить изменения', exact: true }).click();
  await page.reload();
  await expect(page.getByLabel('Имя владельца', { exact: true })).toHaveValue('Демо-преподаватель');
  expect((await state(page)).settings.name).toBe('Демо-преподаватель');
});

test('password form validates values but never stores a replacement password', async ({ page }) => {
  await open(page, '/system/settings', 'Настройки');
  const trigger = page.getByRole('button', { name: 'Изменить пароль', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Изменить пароль' });
  await dialog.getByLabel('Текущий тестовый пароль').fill('wrong');
  await dialog.getByLabel('Новый тестовый пароль').fill('TEST-PASSWORD-ONLY');
  await dialog.getByLabel('Повторите тестовый пароль').fill('TEST-PASSWORD-ONLY');
  await dialog.getByRole('button', { name: 'Проверить форму', exact: true }).click();
  await expect(dialog.getByText('Для примера введите текущий пароль demo.', { exact: true })).toBeVisible();
  await dialog.getByLabel('Текущий тестовый пароль').fill('demo');
  await dialog.getByLabel('Повторите тестовый пароль').fill('mismatch');
  await dialog.getByRole('button', { name: 'Проверить форму', exact: true }).click();
  await expect(dialog.getByText('Тестовые пароли не совпадают.', { exact: true })).toBeVisible();
  await dialog.getByLabel('Повторите тестовый пароль').fill('TEST-PASSWORD-ONLY');
  await dialog.getByRole('button', { name: 'Проверить форму', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await expect(
    page.getByText('Форма проверена. Вход в демо остаётся owner / demo.', { exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('TEST-PASSWORD-ONLY');
});

test('reset confirmation is cancellable and only resets the ARHIV namespace', async ({ page }) => {
  await open(page, '/system/settings', 'Настройки');
  await page.getByLabel('Имя владельца', { exact: true }).fill('Изменённый пример');
  await page.getByRole('button', { name: 'Сохранить изменения', exact: true }).click();
  await page.evaluate(() => localStorage.setItem('another-project:test', 'KEEP'));
  await page.getByRole('button', { name: 'Сбросить демоданные', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Сбросить демонстрацию?' });
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(page.getByLabel('Имя владельца', { exact: true })).toHaveValue('Изменённый пример');
  await page.getByRole('button', { name: 'Сбросить демоданные', exact: true }).click();
  await dialog.getByRole('button', { name: 'Сбросить демоданные', exact: true }).click();
  await expect(page.getByLabel('Имя владельца', { exact: true })).toHaveValue('Владелец');
  expect(await page.evaluate(() => localStorage.getItem('another-project:test'))).toBe('KEEP');
  expect((await state(page)).works).toHaveLength(createSeed().works.length);
  await page.reload();
  await expect(page.getByLabel('Имя владельца', { exact: true })).toHaveValue('Владелец');
});

test('extra session can be closed after confirmation without closing the current one', async ({ page }) => {
  await open(page, '/system/sessions', 'Активные сессии');
  await page.getByRole('button', { name: 'Завершить', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(page.getByText('Safari · телефон · пример', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Завершить остальные сессии', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Завершить сессию', exact: true }).click();
  await expect(page.getByText('Safari · телефон · пример', { exact: true })).not.toBeVisible();
  await expect(page.getByText('Текущий браузер · демо', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Завершить остальные сессии', exact: true })).toBeDisabled();
});

test('2FA demonstrates both validation and an extra login step', async ({ page }) => {
  await open(page, '/system/2fa', 'Двухфакторная защита');
  await page.getByLabel('Код подтверждения', { exact: true }).fill('000000');
  await page.getByRole('button', { name: 'Включить 2FA', exact: true }).click();
  await expect(page.getByText('Введите демонстрационный код 123456.', { exact: true })).toBeVisible();
  await page.getByLabel('Код подтверждения', { exact: true }).fill('123456');
  await page.getByRole('button', { name: 'Включить 2FA', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Демонстрационный шаг включён', exact: true }),
  ).toBeVisible();
  await open(page, '/login', 'Вход в Архив');
  await page.getByLabel('Логин', { exact: true }).fill('owner');
  await page.getByLabel('Пароль', { exact: true }).fill('demo');
  await page.getByLabel('Код подтверждения', { exact: true }).fill('000000');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByText('Введите демонстрационный код 123456.', { exact: true })).toBeVisible();
  await page.getByLabel('Код подтверждения', { exact: true }).fill('123456');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/#\/library$/);
  await open(page, '/system/2fa', 'Двухфакторная защита');
  await page.getByRole('button', { name: 'Отключить 2FA', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Отключить 2FA', exact: true }).click();
  expect((await state(page)).settings.twoFactor).toBe(false);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Включить 2FA', exact: true })).toBeVisible();
});

test('Telegram uses a fixed mock token and persists notification preferences', async ({ page }) => {
  await open(page, '/system/telegram', 'Подключение Telegram');
  const token = page.getByLabel('Токен бота · демо', { exact: true });
  await expect(token).toHaveValue('DEMO-TOKEN');
  await expect(token).toHaveAttribute('readonly', '');
  await page.getByRole('button', { name: 'Проверить подключение', exact: true }).click();
  await expect(page.getByText('Выберите демонстрационный чат.', { exact: true })).toBeVisible();
  await page.getByLabel('Чат владельца', { exact: true }).selectOption('demo');
  await page.getByRole('button', { name: 'Проверить подключение', exact: true }).click();
  await expect(
    page.getByText('Демонстрационная проверка завершена. Соединение не создавалось.', { exact: true }),
  ).toBeVisible();
  await page.getByLabel('Новые работы и обновления', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Сохранить настройки', exact: true }).click();
  await page.reload();
  await expect(page.getByLabel('Чат владельца', { exact: true })).toHaveValue('demo');
  await expect(page.getByLabel('Новые работы и обновления', { exact: true })).not.toBeChecked();
  expect((await state(page)).settings.telegram).toBe(true);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('DEMO-TOKEN');
  await page.getByLabel('Чат владельца', { exact: true }).selectOption('');
  await page.getByRole('button', { name: 'Сохранить настройки', exact: true }).click();
  expect((await state(page)).settings.telegram).toBe(false);
});

test('login validates demo credentials and offers a working help flow', async ({ page }) => {
  await open(page, '/login', 'Вход в Архив');
  await page.getByLabel('Логин', { exact: true }).fill('incorrect');
  await page.getByLabel('Пароль', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(
    page.getByText('Используйте демонстрационные данные: owner / demo.', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Забыли пароль?', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Доступ к демонстрации' });
  await dialog.getByRole('button', { name: 'Заполнить демоданные', exact: true }).click();
  await expect(page.getByLabel('Логин', { exact: true })).toHaveValue('owner');
  await page.getByRole('button', { name: 'Показать пароль', exact: true }).click();
  await expect(page.getByLabel('Пароль', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Скрыть пароль', exact: true }).click();
  await expect(page.getByLabel('Пароль', { exact: true })).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/#\/library$/);
  expect(await page.evaluate(() => sessionStorage.getItem('arhiv-demo:owner'))).toBe('true');
});

test('runtime refuses unsupported, missing and untrusted works', async ({ page }) => {
  for (const id of ['game', 'history', 'peter', 'unsafe', 'null']) {
    await open(page, '/runtime/start/' + id, 'Запуск недоступен');
    await expect(page.getByRole('button', { name: 'Запустить демонстрацию', exact: true })).toHaveCount(0);
  }
  const data = await state(page);
  data.works.find((w) => w.id === 'webapp')!.trustedDemo = false;
  await replaceState(page, data);
  await open(page, '/runtime/start/webapp', 'Запуск недоступен');
  expect((await state(page)).runtime.filter((r) => r.status === 'running')).toHaveLength(0);
});

test('runtime requires an approved active version and a work outside the trash', async ({ page }) => {
  await open(page, '/runtime');
  const data = await state(page);
  const work = data.works.find((w) => w.id === 'webapp')!;
  work.versions[0].status = 'blocked';
  await replaceState(page, data);
  await open(page, '/runtime/start/webapp', 'Запуск недоступен');
  work.versions[0].status = 'ready';
  work.deletedAt = new Date().toISOString();
  await replaceState(page, data);
  await open(page, '/runtime/start/webapp', 'Запуск недоступен');
});

test('runtime preparation can be cancelled without a delayed session appearing', async ({ page }) => {
  await page.clock.install();
  await open(page, '/runtime/start/webapp', 'Запустить демонстрацию');
  await page.getByRole('button', { name: 'Запустить демонстрацию', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Подготовка демонстрации', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Отменить запуск', exact: true }).click();
  await page.clock.fastForward(2500);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Запустить демонстрацию', exact: true }),
  ).toBeVisible();
  expect((await state(page)).runtime.filter((r) => r.status === 'running')).toHaveLength(0);
  expect((await state(page)).events.some((e) => e.title === 'Подготовка демонстрации отменена')).toBe(true);
});

test('a successful runtime session persists and cannot be duplicated', async ({ page }) => {
  const runId = await startRun(page, 'node');
  expect((await state(page)).runtime.find((r) => r.id === runId)?.environment).toBe('node');
  await page.reload();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Демонстрация веб-приложения', exact: true }),
  ).toBeVisible();
  await open(page, '/runtime/start/webapp', 'Демонстрация уже запущена');
  await page.getByRole('link', { name: 'Открыть демонстрацию', exact: true }).click();
  await expect(page).toHaveURL(new RegExp('#/runtime/session/' + runId + '$'));
  expect((await state(page)).runtime.filter((r) => r.status === 'running')).toHaveLength(1);
});

test('QR opens the local sample and stopping invalidates every local view', async ({
  page,
  context,
  browser,
}) => {
  const runId = await startRun(page);
  const qrButton = page.getByRole('button', { name: 'QR-код демонстрации', exact: true });
  await qrButton.click();
  const dialog = page.getByRole('dialog', { name: 'QR-код', exact: true });
  await expect(dialog.locator('.runtime-qr svg')).toHaveCount(1);
  await expect(dialog.getByText('Запуск существует только в этом браузере.', { exact: false })).toBeVisible();
  const viewURL = await dialog.getByRole('link', { name: 'Открыть сайт', exact: true }).getAttribute('href');
  expect(viewURL).toContain('/arhiv-demo/#/view/webapp?run=' + runId);
  const localView = await context.newPage();
  await localView.goto(viewURL!);
  await expect(localView.getByRole('heading', { name: 'Учебный сайт', level: 1, exact: true })).toBeVisible();
  const isolatedContext = await browser.newContext();
  const isolatedView = await isolatedContext.newPage();
  await isolatedView.goto(viewURL!);
  await expect(
    isolatedView.getByRole('heading', { name: 'Демонстрация недоступна', exact: true }),
  ).toBeVisible();
  await isolatedContext.close();
  await page.keyboard.press('Escape');
  await expect(qrButton).toBeFocused();
  await page.getByRole('button', { name: 'Остановить', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Демонстрация веб-приложения', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Остановить', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Остановить', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Демонстрация завершена', level: 1, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'QR-код демонстрации', exact: true })).toHaveCount(0);
  await expect(
    localView.getByRole('heading', { name: 'Демонстрация недоступна', exact: true }),
  ).toBeVisible();
  expect((await state(page)).runtime.find((r) => r.id === runId)?.status).toBe('stopped');
  await localView.close();
});

test('fullscreen traps focus, exits with Escape and returns to its trigger', async ({ page }) => {
  await startRun(page);
  const trigger = page.getByRole('button', { name: 'Полноэкранный режим', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Полноэкранный просмотр демонстрации', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Учебный сайт', exact: true })).toBeVisible();
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await dialog.getByRole('button', { name: 'Выйти из полноэкранного режима', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test('resource shortage and launch failure are inspectable selected scenarios', async ({ page }) => {
  await open(page, '/runtime/start/webapp', 'Запустить демонстрацию');
  await page.getByLabel('Демонстрационный сценарий', { exact: true }).selectOption('resources');
  await page.getByRole('button', { name: 'Запустить демонстрацию', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Недостаточно ресурсов', level: 1, exact: true }),
  ).toBeVisible();
  expect((await state(page)).runtime.filter((r) => r.status === 'running')).toHaveLength(0);
  await page.getByRole('button', { name: 'Изменить сценарий', exact: true }).click();
  await page.getByLabel('Демонстрационный сценарий', { exact: true }).selectOption('error');
  await page.getByRole('button', { name: 'Запустить демонстрацию', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ошибка запуска', level: 1, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Журнал запуска', exact: true }).click();
  await expect(
    page.getByRole('dialog').getByText('Пример ошибки: подготовка не завершена', { exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Попробовать снова', exact: true }).click();
  await expect(page.getByLabel('Демонстрационный сценарий', { exact: true })).toHaveValue('success');
  await open(page, '/runtime/history', 'История запусков');
  await page.getByLabel('Результат демонстрации', { exact: true }).selectOption('error');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.getByLabel('Поиск по истории запусков', { exact: true }).fill('нет такой работы');
  await expect(page.getByRole('heading', { name: 'Запуски не найдены', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Сбросить', exact: true }).click();
  await expect(page.locator('tbody tr')).toHaveCount(2);
});

test('a running session automatically stops after fifteen idle minutes', async ({ page }) => {
  await page.clock.install();
  const runId = await startRun(page);
  await page.clock.fastForward(15 * 60 * 1000 + 2000);
  await expect(
    page.getByRole('heading', { name: 'Демонстрация завершена', level: 1, exact: true }),
  ).toBeVisible();
  expect((await state(page)).runtime.find((r) => r.id === runId)?.status).toBe('idle');
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Демонстрация завершена', level: 1, exact: true }),
  ).toBeVisible();
});

test('opening an expired stored session never revives it', async ({ page }) => {
  await open(page, '/runtime');
  const data = await state(page);
  data.runtime.unshift({
    id: 'expired-demo',
    workId: 'webapp',
    startedAt: Date.now() - 20 * 60 * 1000,
    lastActivityAt: Date.now() - 16 * 60 * 1000,
    endedAt: null,
    status: 'running',
    environment: 'python',
    note: 'Просроченный подготовленный пример',
  });
  await replaceState(page, data);
  await open(page, '/runtime/session/expired-demo', 'Демонстрация завершена');
  expect((await state(page)).runtime.find((r) => r.id === 'expired-demo')?.status).toBe('idle');
});

test('missing runtime IDs produce a recoverable screen', async ({ page }) => {
  await open(page, '/runtime/session/null', 'Демонстрация недоступна');
  await page.locator('main').getByRole('link', { name: 'Активные демонстрации', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Активных демонстраций нет', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Запустить учебный сайт', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Запустить демонстрацию', level: 1, exact: true }),
  ).toBeVisible();
});

test('runtime QR cannot bypass session rules after the work type is changed', async ({ page }) => {
  const runId = await startRun(page);
  const data = await state(page);
  data.works.find((work) => work.id === 'webapp')!.type = 'site';
  await replaceState(page, data);
  await open(page, `/view/webapp?run=${runId}`);
  await expect(page.getByRole('heading', { name: 'Демонстрация недоступна', exact: true })).toBeVisible();
  data.runtime.find((run) => run.id === runId)!.status = 'stopped';
  await replaceState(page, data);
  await open(page, `/view/webapp?run=${runId}`);
  await expect(page.getByRole('heading', { name: 'Демонстрация недоступна', exact: true })).toBeVisible();
  await open(page, '/view/history?run=unknown-session');
  await expect(page.getByRole('heading', { name: 'Демонстрация недоступна', exact: true })).toBeVisible();
});
