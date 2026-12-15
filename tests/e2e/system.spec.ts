import { expect, test, type Page } from '@playwright/test';
import { createSeed } from '../../src/data/seed';
import type { DemoState } from '../../src/data/schema';
import { decodeQr } from '../helpers/qr';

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
  await open(page, '/system/monitor', 'Мониторинг');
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
  await expect(page.getByText('Загрузки приостановлены', { exact: true })).toBeVisible();
  expect((await state(page)).settings.lowStorage).toBe(true);
  await page.reload();
  await expect(page.getByLabel('Недостаточно места для новых работ', { exact: true })).toBeChecked();
  await open(page, '/system/monitor', 'Мониторинг');
  await expect(page.locator('.metric-card').nth(2)).toContainText('92%');
  await expect(page.getByText('Внимание: свободно менее 10%', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Открыть хранилище', exact: true }).click();
  await page.getByLabel('Недостаточно места для новых работ', { exact: true }).uncheck();
  await expect(page.getByRole('heading', { name: 'Занято 12,4 ГБ из 40 ГБ' })).toBeVisible();
});

test('monitoring adapts to the compact tablet and phone composition without losing service data', async ({
  page,
}) => {
  await open(page, '/system/monitor', 'Мониторинг');
  await expect(page.getByRole('img', { name: /История нагрузки CPU/ })).toBeVisible();
  const services = page.getByRole('region', { name: 'Сервисы', exact: true });
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(page.locator('.metric-card')).toHaveCount(4);
    await expect(page.getByRole('img', { name: /История нагрузки CPU/ })).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Фоновые задачи', exact: true })).toBeHidden();
    await expect(services.getByRole('columnheader', { name: 'Сервис', exact: true })).toBeVisible();
    await expect(services.getByRole('columnheader', { name: 'Состояние', exact: true })).toBeVisible();
    await expect(services.locator('tbody tr')).toHaveCount(7);
    await expect(services.getByRole('row').filter({ hasText: 'GigaChat API' })).toContainText('Не подключён');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(page.getByRole('img', { name: /История нагрузки CPU/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Фоновые задачи', exact: true })).toBeVisible();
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
  expect((await state(page)).settings.gigaChat).toBe(true);
  const data = await state(page);
  data.events = [];
  await replaceState(page, data);
  await expect(giga).toContainText('Подключено · демо');
  await expect(giga.getByRole('button', { name: 'Проверить', exact: true })).toBeEnabled();
});

test('leaving an integration check cancels its pending completion', async ({ page }) => {
  await page.clock.install();
  await open(page, '/system/integrations', 'Интеграции');
  const clam = page
    .locator('.integration-list > li')
    .filter({ has: page.getByRole('heading', { name: 'ClamAV', exact: true }) });
  await clam.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(clam.getByRole('button', { name: 'Проверяем…', exact: true })).toBeDisabled();
  await expect(page.locator('.integration-list button:not(:disabled)')).toHaveCount(0);
  await open(page, '/system/monitor', 'Мониторинг');
  await page.clock.fastForward(2000);
  expect((await state(page)).events.some((event) => event.title === 'Проверка интеграции · ClamAV')).toBe(
    false,
  );
  await open(page, '/system/integrations', 'Интеграции');
  await expect(clam.getByRole('button', { name: 'Проверить', exact: true })).toBeEnabled();
});

test('storage refusal keeps existing works and offers recovery through storage settings', async ({
  page,
}) => {
  await open(page, '/system/storage', 'Хранилище');
  const works = (await state(page)).works;
  await page.getByLabel('Недостаточно места для новых работ', { exact: true }).check();
  await open(page, '/system/storage/full', 'Недостаточно места');
  await expect(page.getByText('Новая загрузка не принята.', { exact: true })).toBeVisible();
  expect((await state(page)).works).toEqual(works);
  await page.getByRole('link', { name: 'К хранилищу', exact: true }).click();
  await page.getByLabel('Недостаточно места для новых работ', { exact: true }).uncheck();
  await expect(page.getByRole('heading', { name: 'Занято 12,4 ГБ из 40 ГБ', exact: true })).toBeVisible();
  expect((await state(page)).works).toEqual(works);
});

test('notifications open, return focus and persist their read state', async ({ page }) => {
  await open(page, '/system/notifications', 'Уведомления');
  const trigger = page.getByRole('button', { name: /Новая работа ожидает одобрения/ });
  const noticeRow = page.locator('tbody tr').filter({ has: trigger });
  await expect(noticeRow.locator('time')).toContainText('15.12');
  await expect(noticeRow.locator('time')).toContainText('11:30');
  await expect(noticeRow.locator('time')).toHaveAttribute('datetime', '2026-12-15T08:30:00.000Z');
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
  await expect(token).toHaveAttribute('type', 'password');
  await expect(page.locator('.notification-preferences input[type="checkbox"]')).toHaveCount(5);
  await page.getByRole('button', { name: 'Проверить подключение', exact: true }).click();
  await expect(page.getByText('Выберите демонстрационный чат.', { exact: true })).toBeVisible();
  await page.getByLabel('Чат владельца', { exact: true }).selectOption('demo');
  await page.getByRole('button', { name: 'Проверить подключение', exact: true }).click();
  await expect(
    page.getByText('Демонстрационная проверка завершена. Соединение не создавалось.', { exact: true }),
  ).toBeVisible();
  await page.getByLabel('Новые работы и обновления', { exact: true }).uncheck();
  await page.getByLabel('CPU, RAM и свободное место', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Сохранить настройки', exact: true }).click();
  await page.reload();
  await expect(page.getByLabel('Чат владельца', { exact: true })).toHaveValue('demo');
  await expect(page.getByLabel('Новые работы и обновления', { exact: true })).not.toBeChecked();
  await expect(page.getByLabel('CPU, RAM и свободное место', { exact: true })).not.toBeChecked();
  await expect(page.getByLabel('Восстановление сервисов', { exact: true })).toBeChecked();
  await expect(page.getByLabel('Ошибки обработки и интеграций', { exact: true })).toBeChecked();
  expect((await state(page)).settings.telegram).toBe(true);
  expect((await state(page)).settings.notifyResources).toBe(false);
  expect((await state(page)).settings.notifyRecovery).toBe(true);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('DEMO-TOKEN');
  await page.getByLabel('CPU, RAM и свободное место', { exact: true }).check();
  await page.getByLabel('Восстановление сервисов', { exact: true }).uncheck();
  await page.getByLabel('Ошибки обработки и интеграций', { exact: true }).uncheck();
  await page.getByLabel('Чат владельца', { exact: true }).selectOption('');
  await page.getByRole('button', { name: 'Сохранить настройки', exact: true }).click();
  expect((await state(page)).settings.telegram).toBe(false);
  await page.reload();
  await expect(page.getByLabel('CPU, RAM и свободное место', { exact: true })).toBeChecked();
  await expect(page.getByLabel('Восстановление сервисов', { exact: true })).not.toBeChecked();
  await expect(page.getByLabel('Ошибки обработки и интеграций', { exact: true })).not.toBeChecked();
  await expect(page.getByLabel('Завершение проверок и угрозы', { exact: true })).toBeChecked();
});

test('resource warnings and recovery notices respect separate saved categories', async ({ page }) => {
  await open(page, '/system/telegram', 'Подключение Telegram');
  const originalCount = (await state(page)).notifications.length;
  await page.getByLabel('CPU, RAM и свободное место', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Сохранить настройки', exact: true }).click();
  await open(page, '/system/storage', 'Хранилище');
  await page.getByLabel('Недостаточно места для новых работ', { exact: true }).check();
  expect((await state(page)).notifications).toHaveLength(originalCount);
  await page.getByLabel('Недостаточно места для новых работ', { exact: true }).uncheck();
  let data = await state(page);
  expect(data.notifications).toHaveLength(originalCount + 1);
  expect(data.notifications[0]).toMatchObject({ title: 'Место для загрузок снова доступно', read: false });
  await open(page, '/system/telegram', 'Подключение Telegram');
  await page.getByLabel('CPU, RAM и свободное место', { exact: true }).check();
  await page.getByLabel('Восстановление сервисов', { exact: true }).uncheck();
  await page.getByLabel('Ошибки обработки и интеграций', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Сохранить настройки', exact: true }).click();
  await open(page, '/system/storage', 'Хранилище');
  await page.getByLabel('Недостаточно места для новых работ', { exact: true }).check();
  data = await state(page);
  expect(data.notifications).toHaveLength(originalCount + 2);
  expect(data.notifications[0]).toMatchObject({
    title: 'Мало места на сервере',
    level: 'warning',
    read: false,
  });
  await page.getByLabel('Недостаточно места для новых работ', { exact: true }).uncheck();
  expect((await state(page)).notifications).toHaveLength(originalCount + 2);
  await open(page, '/system/notifications', 'Уведомления');
  await page.getByRole('button', { name: /Мало места на сервере/ }).click();
  await expect(page.getByRole('dialog')).toContainText('существующие работы сохранены');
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
  const now = new Date('2026-12-15T12:00:00Z');
  await page.clock.install({ time: now });
  await open(page, '/runtime/start/webapp', 'Запустить демонстрацию');
  await page.clock.pauseAt(new Date('2026-12-15T12:01:00Z'));
  await page.getByRole('button', { name: 'Запустить демонстрацию', exact: true }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Подготовка демонстрации', exact: true }),
  ).toBeVisible();
  const cancel = page.getByRole('button', { name: 'Отменить запуск', exact: true });
  const before = await cancel.boundingBox();
  await page.clock.fastForward(800);
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '75');
  expect((await cancel.boundingBox())!.y).toBe(before!.y);
  await cancel.click();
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

test('runtime history retains the launched version after the active work is rolled back', async ({
  page,
}) => {
  await open(page, '/library', 'Все работы');
  const data = await state(page);
  const work = data.works.find((item) => item.id === 'webapp')!;
  work.versions.push({ ...work.versions[0], id: 'webapp-v2', number: 2, note: 'Вторая одобренная версия' });
  work.activeVersion = 'webapp-v2';
  await replaceState(page, data);
  const runId = await startRun(page);
  expect((await state(page)).runtime.find((run) => run.id === runId)).toMatchObject({
    versionId: 'webapp-v2',
    versionNumber: 2,
  });
  await open(page, '/work/webapp/versions', 'История версий');
  await page
    .getByRole('row')
    .filter({ hasText: 'Версия 1' })
    .getByRole('button', { name: 'Восстановить', exact: true })
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Восстановить', exact: true }).click();
  expect((await state(page)).works.find((item) => item.id === 'webapp')?.activeVersion).toBe('webapp-v1');
  await open(page, '/runtime/session/' + runId, 'Демонстрация веб-приложения');
  await page.getByRole('button', { name: 'Остановить', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Остановить', exact: true }).click();
  await open(page, '/runtime/history', 'История запусков');
  await expect(page.getByRole('columnheader', { name: 'Работа / версия', exact: true })).toBeVisible();
  await expect(
    page.getByRole('cell').filter({ hasText: 'Учебный сайт' }).filter({ hasText: 'v2' }),
  ).toBeVisible();
  await expect(
    page.getByRole('cell').filter({ hasText: 'Учебный сайт' }).filter({ hasText: 'Версия не записана' }),
  ).toBeVisible();
  await page.reload();
  expect((await state(page)).runtime.find((run) => run.id === runId)).toMatchObject({
    versionId: 'webapp-v2',
    versionNumber: 2,
  });
  await expect(
    page.getByRole('cell').filter({ hasText: 'Учебный сайт' }).filter({ hasText: 'v2' }),
  ).toBeVisible();
});

test('QR opens the local sample and stopping invalidates every local view', async ({
  page,
  context,
  browser,
}) => {
  const runId = await startRun(page);
  const viewURL = await page
    .locator('.runtime-controls')
    .getByRole('link', { name: 'Открыть сайт', exact: true })
    .getAttribute('href');
  const qrButton = page.getByRole('button', { name: 'QR-код демонстрации', exact: true });
  await qrButton.click();
  const dialog = page.getByRole('dialog', { name: 'QR-код', exact: true });
  await expect(dialog.locator('.runtime-qr svg')).toHaveCount(1);
  expect(await decodeQr(dialog.locator('.runtime-qr > svg'))).toBe(viewURL);
  await expect(
    dialog.getByText('Демо: доступен только в этом браузере, пока идёт запуск.', { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByRole('button')).toHaveCount(1);
  await expect(dialog.getByRole('link')).toHaveCount(0);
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

test('expanded runtime keeps the shell, returns to its trigger and does not exit when opening QR', async ({
  page,
}) => {
  await startRun(page);
  const trigger = page.getByRole('button', { name: 'Полноэкранный режим', exact: true });
  await trigger.click();
  const scene = page.getByRole('region', { name: 'Полноэкранный просмотр демонстрации', exact: true });
  await expect(
    page.getByRole('heading', { name: 'Полноэкранный режим', level: 1, exact: true }),
  ).toBeVisible();
  await expect(scene).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.sidebar')).toBeVisible();
  await expect(scene.getByRole('heading', { name: 'Учебный сайт', exact: true })).toBeVisible();
  await expect(scene).toBeFocused();
  const qrTrigger = scene.getByRole('button', { name: 'QR-код демонстрации в полном экране', exact: true });
  await qrTrigger.click();
  await expect(page.getByRole('dialog', { name: 'QR-код', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(qrTrigger).toBeFocused();
  await expect(scene).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(scene).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await scene.getByRole('button', { name: 'Выйти из полноэкранного режима', exact: true }).click();
  await expect(scene).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test('remote application screen is an explicit future mockup with disabled launch controls', async ({
  page,
}) => {
  await open(page, '/runtime/remote', 'Удалённый экран приложения');
  await expect(
    page.getByText('Этот экран предусмотрен макетом как будущее расширение.', { exact: false }),
  ).toBeVisible();
  const scene = page.getByRole('region', { name: 'Макет удалённого экрана', exact: true });
  await expect(scene.getByRole('button', { name: 'Полноэкранный режим', exact: true })).toBeDisabled();
  await expect(scene.getByRole('button', { name: 'Остановить', exact: true })).toBeDisabled();
  await expect(page.locator('iframe, object, embed')).toHaveCount(0);
  expect((await state(page)).runtime.filter((run) => run.status === 'running')).toHaveLength(0);
});

test('resource shortage and launch failure are inspectable selected scenarios', async ({ page }) => {
  await open(page, '/runtime/start/webapp', 'Запустить демонстрацию');
  await page.getByLabel('Демонстрационный сценарий', { exact: true }).selectOption('resources');
  await page.getByRole('button', { name: 'Запустить демонстрацию', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Недостаточно ресурсов', level: 1, exact: true }),
  ).toBeVisible();
  expect((await state(page)).runtime.filter((r) => r.status === 'running')).toHaveLength(0);
  expect((await state(page)).notifications[0]).toMatchObject({
    title: 'Недостаточно ресурсов для демонстрации',
    level: 'warning',
    read: false,
  });
  await page.getByRole('button', { name: 'Изменить сценарий', exact: true }).click();
  await page.getByLabel('Демонстрационный сценарий', { exact: true }).selectOption('error');
  await page.getByRole('button', { name: 'Запустить демонстрацию', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ошибка запуска', level: 1, exact: true })).toBeVisible();
  expect((await state(page)).notifications[0]).toMatchObject({
    title: 'Ошибка запуска демонстрации',
    level: 'error',
    read: false,
  });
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
