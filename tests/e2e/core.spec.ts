import { expect, test, type Page } from '@playwright/test';
import { createSeed } from '../../src/data/seed';
import { decodeQr } from '../helpers/qr';

const key = 'arhiv-demo:v1';
const goto = (page: Page, route: string) => page.goto(`./#${route}`);
const readState = (page: Page) =>
  page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey) || 'null'), key);

test('library search, filters, favorites, list and browser history', async ({ page }) => {
  await goto(page, '/library');
  await expect(page.locator('.work-card')).toHaveCount(15);
  await page.getByLabel('Поиск работ', { exact: true }).fill('Интерактивная карта');
  await expect(page.locator('.work-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Сбросить фильтры', exact: true }).click();
  await page.getByRole('button', { name: 'Фильтры', exact: true }).click();
  await page.getByLabel('Тип работы', { exact: true }).selectOption('presentation');
  await page.getByRole('button', { name: 'Показать работы', exact: true }).click();
  await expect(page).toHaveURL(/type=presentation/);
  await expect(page.locator('.work-card')).toHaveCount(1);
  await page.goBack();
  await expect(page).not.toHaveURL(/type=presentation/);
  await expect(page.locator('.work-card')).toHaveCount(15);
  await page.getByRole('button', { name: 'Список', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Все работы списком' }).locator('tbody tr')).toHaveCount(15);
  await page.getByRole('button', { name: 'Плитка', exact: true }).click();
  const card = page
    .locator('.work-card')
    .filter({ has: page.getByRole('link', { name: 'Реформы Петра I', exact: true }) });
  await card.getByRole('button', { name: 'Действия: Реформы Петра I', exact: true }).click();
  await page
    .getByRole('group', { name: 'Действия: Реформы Петра I' })
    .getByRole('button', { name: 'В избранное', exact: true })
    .click();
  await goto(page, '/library?favorite=1');
  await expect(page.locator('.work-card')).toHaveCount(3);
  await page.reload();
  await expect(page.locator('.work-card')).toHaveCount(3);
});

test('catalog creation, duplicate validation, nesting, bulk move, rename and removal preserve works', async ({
  page,
}) => {
  await goto(page, '/library');
  await page.getByRole('button', { name: 'Создать каталог', exact: true }).click();
  await page.getByLabel('Название каталога', { exact: true }).fill('История · демо');
  await page.getByRole('dialog').getByRole('button', { name: 'Создать каталог', exact: true }).click();
  const parent = (await readState(page)).catalogs[0].id;
  await expect(page.getByRole('heading', { level: 1, name: 'История · демо' })).toBeVisible();
  await page.getByRole('button', { name: 'Создать каталог', exact: true }).click();
  await page.getByLabel('Название каталога', { exact: true }).fill('История · демо');
  await page.getByRole('dialog').getByRole('button', { name: 'Создать каталог', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('уже есть каталог');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Действия с каталогом', exact: true }).click();
  await page.getByRole('button', { name: 'Создать вложенный каталог' }).click();
  await page.getByLabel('Название каталога').fill('Проекты');
  await page.getByRole('dialog').getByRole('button', { name: 'Создать каталог', exact: true }).click();
  await goto(page, '/library');
  await page.getByRole('checkbox', { name: 'Выбрать: Интерактивная карта', exact: true }).check();
  await page.getByRole('button', { name: 'Переместить', exact: true }).click();
  await page.getByRole('dialog').getByRole('combobox').selectOption(parent);
  await page.getByRole('dialog').getByRole('button', { name: 'Переместить', exact: true }).click();
  await goto(page, `/catalog/${parent}`);
  await expect(page.locator('.work-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Действия с каталогом', exact: true }).click();
  await page.getByRole('button', { name: 'Переименовать', exact: true }).click();
  await page.getByLabel('Название каталога').fill('История: готовые работы');
  await page.getByRole('dialog').getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'История: готовые работы' })).toBeVisible();
  await page.getByRole('button', { name: 'Действия с каталогом', exact: true }).click();
  await page.getByRole('button', { name: 'Удалить каталог', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить каталог', exact: true }).click();
  const state = await readState(page);
  expect(state.catalogs).toHaveLength(1);
  expect(state.catalogs[0].parentId).toBe('');
  expect(state.works.find((work: { id: string }) => work.id === 'history').catalogId).toBe('');
  expect(state.works).toHaveLength(16);
});

test('owner article editor treats HTML as text and publishes a saved draft', async ({ page }) => {
  await goto(page, '/article/new');
  await page.getByLabel('Заголовок', { exact: true }).fill('Учебная статья');
  await page.getByLabel('Автор', { exact: true }).selectOption('student-1');
  await page
    .getByLabel('Содержание статьи')
    .fill('## Источник\n<script>window.ARHIV_EXECUTED=true</script>\nБезопасный текст.');
  await page.getByRole('button', { name: 'Сохранить черновик', exact: true }).click();
  await page.getByRole('link', { name: 'Открыть работу', exact: true }).click();
  await expect(page.locator('.reading-sheet')).toContainText('<script>window.ARHIV_EXECUTED=true</script>');
  expect(
    await page.evaluate(() => (window as unknown as Record<string, unknown>).ARHIV_EXECUTED),
  ).toBeUndefined();
  await page.getByRole('button', { name: 'Опубликовать · демо', exact: true }).click();
  await expect(page.locator('.detail-info')).toContainText('Одобрено');
  await page.getByRole('button', { name: 'Комментарий', exact: true }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Проверено в демонстрации');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Сохранить/ })
    .click();
  await page.reload();
  await expect(page.locator('.description-block')).toContainText('Проверено в демонстрации');
});

test('owner file upload stores metadata only, never runs HTML and generates an inert download', async ({
  page,
}) => {
  const external: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:4173/') && !request.url().startsWith('blob:'))
      external.push(request.url());
  });
  await goto(page, '/add');
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Прикрепите');
  const payload = '<script>window.ARHIV_EXECUTED=true;fetch("https://example.com/never")</script>';
  await page
    .getByLabel('Прикрепить тестовый файл')
    .setInputFiles({ name: 'local-example.html', mimeType: 'text/html', buffer: Buffer.from(payload) });
  await expect(page.locator('.file-drop')).toContainText('local-example.html');
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByLabel('Название работы', { exact: true }).fill('Безопасная загрузка HTML');
  await page.getByLabel('Тип работы', { exact: true }).selectOption('site');
  await page.getByRole('button', { name: 'Добавить и опубликовать', exact: true }).click();
  await page.getByRole('link', { name: 'Открыть работу', exact: true }).click();
  await expect(page.getByText('Файл хранится только как сведения', { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => (window as unknown as Record<string, unknown>).ARHIV_EXECUTED),
  ).toBeUndefined();
  const state = await readState(page);
  const work = state.works.find((item: { title: string }) => item.title === 'Безопасная загрузка HTML');
  expect(work.trustedDemo).toBe(false);
  expect(JSON.stringify(state)).not.toContain(payload);
  expect(Object.keys(work.versions[0].file).sort()).toEqual(['digest', 'name', 'size', 'type']);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать демо-описание', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/-demo\.txt$/);
  await goto(page, `/view/${work.id}`);
  await expect(page.getByRole('heading', { name: 'Предпросмотр недоступен', exact: true })).toBeVisible();
  expect(external).toEqual([]);
});

test('external URLs are validated as text and never fetched', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('https://example.com')) external.push(request.url());
  });
  await goto(page, '/add');
  await page.getByRole('button', { name: 'Добавить ссылку', exact: true }).click();
  await page.getByLabel('Адрес страницы', { exact: true }).fill('javascript:alert(1)');
  await page.getByRole('button', { name: 'Проверить адрес', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('корректный адрес');
  await page.getByLabel('Адрес страницы', { exact: true }).fill('https://example.com/project');
  await page.getByRole('button', { name: 'Проверить адрес', exact: true }).click();
  await expect(
    page.getByText('✓ Формат адреса корректен · сайт не запрашивался', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByLabel('Название работы', { exact: true }).fill('Внешний учебный адрес');
  await page.getByRole('button', { name: 'Добавить и опубликовать', exact: true }).click();
  await page.getByRole('link', { name: 'Открыть работу', exact: true }).click();
  await expect(page.getByText('https://example.com/project', { exact: true })).toBeVisible();
  expect(external).toEqual([]);
});

test('approved version rollback, protected current version and history removal', async ({ page }) => {
  await goto(page, '/work/history/versions');
  await expect(page.getByRole('button', { name: 'Удалить версию 2', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Восстановить', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Восстановить', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Версия 1' })).toContainText('Основная');
  await expect(page.getByRole('button', { name: 'Удалить версию 1', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Удалить версию 2', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить версию', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Версии работы' }).locator('tbody tr')).toHaveCount(1);
  await page.reload();
  expect(
    (await readState(page)).works.find((work: { id: string }) => work.id === 'history').activeVersion,
  ).toBe('history-v1');
});

test('QR modal, built-in history, quiz and presentation are interactive', async ({ page }) => {
  await goto(page, '/library');
  const trigger = page.getByRole('button', { name: 'QR-код: Интерактивная карта', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'QR-код', exact: true });
  await expect(dialog.locator('svg[role="img"],svg').first()).toBeVisible();
  expect(await decodeQr(dialog.locator('.qr-content > svg'))).toBe(
    'http://127.0.0.1:4173/arhiv-demo/#/view/history',
  );
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await goto(page, '/view/history');
  await page.getByRole('button', { name: 'Начать изучение', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Хронология' })).toContainText('1721');
  await page.getByRole('button', { name: 'Свернуть хронологию' }).click();
  await expect(page.getByRole('region', { name: 'Хронология' })).toHaveCount(0);
  await goto(page, '/view/quiz');
  for (const [index, answer] of ['1721', 'Санкт-Петербург', 'Табель о рангах'].entries()) {
    await page.getByRole('button', { name: answer, exact: true }).click();
    await page
      .getByRole('button', { name: index === 2 ? 'Показать результат' : 'Следующий вопрос', exact: true })
      .click();
  }
  await expect(page.getByRole('heading', { name: '3 из 3', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Пройти ещё раз' }).click();
  await expect(page.getByText('ИСТОРИЧЕСКИЙ КВИЗ · 1 / 3')).toBeVisible();
  await goto(page, '/view/time');
  await expect(page.getByRole('button', { name: 'Назад', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Далее', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Причины кризиса', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Далее', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Далее', exact: true })).toBeDisabled();
});

test('dropdown escapes a scroll table and modal keyboard focus stays inside', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await goto(page, '/library');
  await page.getByRole('button', { name: 'Список', exact: true }).click();
  const trigger = page.getByRole('button', { name: 'Действия: Интерактивная карта', exact: true });
  await trigger.click();
  const group = page.getByRole('group', { name: 'Действия: Интерактивная карта' });
  await expect(group.getByRole('button', { name: 'В корзину', exact: true })).toBeVisible();
  const bounds = await group.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(391);
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.getByRole('button', { name: 'Фильтры', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Фильтры библиотеки' });
  for (let index = 0; index < 12; index++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Фильтры', exact: true })).toBeFocused();
});

test('corrupted storage recovers; blocked and full storage retain a usable in-memory demo', async ({
  page,
  context,
}) => {
  await page.addInitScript((storageKey) => localStorage.setItem(storageKey, '{broken-json'), key);
  await goto(page, '/library');
  await expect(page.getByRole('status')).toContainText('Сохранённые данные не удалось прочитать');
  await expect(page.locator('.work-card')).toHaveCount(15);
  const blocked = await context.newPage();
  await blocked.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new DOMException('Denied', 'SecurityError');
    };
    Storage.prototype.setItem = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await goto(blocked, '/library');
  await expect(blocked.getByRole('status')).toContainText('Хранилище браузера недоступно');
  await blocked.getByRole('button', { name: 'Создать каталог', exact: true }).click();
  await blocked.getByLabel('Название каталога').fill('В памяти вкладки');
  await blocked.getByRole('dialog').getByRole('button', { name: 'Создать каталог', exact: true }).click();
  await expect(blocked.getByRole('heading', { level: 1, name: 'В памяти вкладки' })).toBeVisible();
  await expect(blocked.locator('.storage-warning')).toContainText('до закрытия вкладки');
  await blocked.close();
});

test('separate browser tabs synchronize changes using storage events', async ({ page, context }) => {
  await goto(page, '/library');
  const second = await context.newPage();
  await goto(second, '/library');
  await page.getByRole('button', { name: 'Создать каталог', exact: true }).click();
  await page.getByLabel('Название каталога').fill('Общая локальная библиотека');
  await page.getByRole('dialog').getByRole('button', { name: 'Создать каталог', exact: true }).click();
  await expect(second.getByRole('link', { name: /Общая локальная библиотека/ })).toBeVisible();
  await second.close();
});

test('bulk deletion and undo preserve every selected work', async ({ page }) => {
  await goto(page, '/library');
  for (const title of ['Интерактивная карта', 'Реформы Петра I'])
    await page.getByRole('checkbox', { name: `Выбрать: ${title}`, exact: true }).check();
  await page.getByRole('button', { name: 'Удалить', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'В корзину', exact: true }).click();
  await expect(page.locator('.work-card')).toHaveCount(13);
  await page.getByRole('status').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.locator('.work-card')).toHaveCount(15);
  await page.reload();
  await expect(page.locator('.work-card')).toHaveCount(15);
});

test('corrupted persisted date is recovered without a route crash', async ({ page }) => {
  const state = createSeed();
  state.works[0].updatedAt = 'invalid-date';
  await page.addInitScript(({ storageKey, data }) => localStorage.setItem(storageKey, JSON.stringify(data)), {
    storageKey: key,
    data: state,
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await goto(page, '/work/history');
  await expect(page.locator('.storage-warning')).toContainText('Сохранённые данные не удалось прочитать');
  await expect(page.getByRole('heading', { level: 1, name: 'Интерактивная карта' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('reset clears the active student session even when sessionStorage writes and removal are blocked', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    const remove = Storage.prototype.removeItem;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
      if (this === sessionStorage) throw new DOMException('Denied', 'SecurityError');
      return set.call(this, key, value);
    };
    Storage.prototype.removeItem = function (this: Storage, key: string) {
      if (this === sessionStorage) throw new DOMException('Denied', 'SecurityError');
      return remove.call(this, key);
    };
  });
  await goto(page, '/submit/history-project/update');
  await page.getByLabel('Ваш логин', { exact: true }).fill('demo-1');
  await page.getByLabel('Личный код доступа', { exact: true }).fill('DEMO-2026');
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Отправить обновление', exact: true })).toBeVisible();
  // Hash navigation keeps the same document and its memory-only session alive.
  await page.evaluate(() => {
    location.hash = '/system/settings';
  });
  await page.getByRole('button', { name: 'Сбросить демоданные', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Сбросить демоданные', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.evaluate(() => {
    location.hash = '/submit/history-project/update';
  });
  await expect(page.getByLabel('Ваш логин', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Отправить обновление', exact: true })).toHaveCount(0);
});
