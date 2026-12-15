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
  await expect(page.getByRole('heading', { name: 'Работа опубликована', exact: true })).toBeVisible();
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
  await expect(page.getByRole('heading', { name: 'Работа опубликована', exact: true })).toBeVisible();
  const added = (await state(page)).works.find((work) => work.title === 'Замена источника');
  expect(added?.versions[0].file?.name).toBe('replacement.zip');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

async function selectArticleText(page: Page) {
  const editor = page.getByRole('textbox', { name: 'Содержание статьи', exact: true });
  await editor.focus();
  await page.keyboard.press('ControlOrMeta+A');
  return editor;
}

async function addNestedCatalogs(page: Page) {
  await page.goto('./#/library');
  await expect(page.getByRole('heading', { name: 'Все работы', exact: true })).toBeVisible();
  const data = await state(page);
  data.catalogs = [
    { id: 'course', name: 'Учебный курс', parentId: '' },
    { id: 'chapter', name: 'Раздел 1', parentId: 'course' },
  ];
  await page.evaluate(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), {
    key: storageKey,
    data,
  });
  await page.reload();
}

async function prepareFile(page: Page, title: string) {
  await page.getByLabel('Прикрепить тестовый файл', { exact: true }).setInputFiles({
    name: 'portfolio.zip',
    mimeType: 'application/zip',
    buffer: emptyZip,
  });
  await expect(page.getByText('portfolio.zip', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByLabel('Название работы', { exact: true }).fill(title);
}

test('article is a single screen and selection formatting survives draft and reader', async ({ page }) => {
  await addNestedCatalogs(page);
  await page.goto('./#/add?catalog=chapter');
  await page.getByRole('button', { name: 'Написать статью', exact: true }).click();
  await expect(page).toHaveURL(/#\/article\/new\?catalog=chapter$/);
  await expect(page.getByRole('group', { name: 'Шаги добавления', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Автор', { exact: true })).toHaveValue('');
  await page.getByLabel('Заголовок', { exact: true }).fill('Оформленная статья');
  await page.getByLabel('Автор', { exact: true }).selectOption('student-3');
  const catalog = page.getByLabel('Каталог (необязательно)', { exact: true });
  await expect(catalog).toHaveValue('chapter');
  await expect(catalog.locator('option:checked')).toHaveText('Учебный курс / Раздел 1');
  const editor = page.getByRole('textbox', { name: 'Содержание статьи', exact: true });
  await editor.fill('Важная мысль');
  await selectArticleText(page);
  await page.getByRole('button', { name: 'Полужирный текст', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Полужирный текст', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Курсив', exact: true }).click();
  await page.getByRole('button', { name: 'Подчёркнутый текст', exact: true }).click();
  await expect(editor.locator('b, strong')).toContainText('Важная мысль');
  await expect(editor.locator('i, em')).toContainText('Важная мысль');
  await expect(editor.locator('u')).toContainText('Важная мысль');
  await page.reload();
  await expect(page.getByLabel('Заголовок', { exact: true })).toHaveValue('Оформленная статья');
  await expect(editor.locator('strong')).toContainText('Важная мысль');
  await expect(editor.locator('em')).toContainText('Важная мысль');
  await expect(editor.locator('u')).toContainText('Важная мысль');
  await page.getByRole('button', { name: 'Сохранить черновик', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Черновик сохранён', exact: true })).toBeVisible();
  const work = (await state(page)).works.find((item) => item.title === 'Оформленная статья')!;
  expect(work).toMatchObject({
    type: 'article',
    status: 'draft',
    catalogId: 'chapter',
    authors: ['student-3'],
    groupId: 'group-2',
    trustedDemo: false,
  });
  await page.getByRole('link', { name: 'Открыть работу', exact: true }).click();
  await expect(page.locator('.reading-sheet strong')).toContainText('Важная мысль');
  await expect(page.locator('.reading-sheet em')).toContainText('Важная мысль');
  await expect(page.locator('.reading-sheet u')).toContainText('Важная мысль');
});

test('article heading, list, emphasis toggle and undo change the selected text', async ({ page }) => {
  await page.goto('./#/article/new');
  const editor = page.getByRole('textbox', { name: 'Содержание статьи', exact: true });
  await editor.fill('Заголовок абзаца');
  await selectArticleText(page);
  await page.getByLabel('Стиль текста', { exact: true }).selectOption('h2');
  await expect(editor.locator('h2')).toHaveText('Заголовок абзаца');
  await selectArticleText(page);
  await page.getByLabel('Стиль текста', { exact: true }).selectOption('p');
  await expect(editor.locator('h2')).toHaveCount(0);
  await selectArticleText(page);
  await page.getByRole('button', { name: 'Список', exact: true }).click();
  await expect(editor.locator('ul > li')).toHaveText('Заголовок абзаца');
  await page.getByRole('button', { name: 'Список', exact: true }).click();
  await expect(editor.locator('ul')).toHaveCount(0);
  await selectArticleText(page);
  await page.getByRole('button', { name: 'Полужирный текст', exact: true }).click();
  await expect(editor.locator('b, strong')).toHaveText('Заголовок абзаца');
  await page.getByRole('button', { name: 'Полужирный текст', exact: true }).click();
  await expect(editor.locator('b, strong')).toHaveCount(0);
  await editor.focus();
  await page.keyboard.press('ControlOrMeta+Z');
  await expect(editor.locator('b, strong')).toHaveText('Заголовок абзаца');
  await page.keyboard.press('ControlOrMeta+Shift+Z');
  await expect(editor.locator('b, strong')).toHaveCount(0);
});

test('article links validate URLs and image inserts keep only inert metadata', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith('http://127.0.0.1:4173/'))
      external.push(request.url());
  });
  await page.goto('./#/article/new');
  await page.getByLabel('Заголовок', { exact: true }).fill('Статья со ссылкой и изображением');
  await page.getByLabel('Автор', { exact: true }).selectOption('student-1');
  const editor = page.getByRole('textbox', { name: 'Содержание статьи', exact: true });
  await editor.fill('Источник');
  await selectArticleText(page);
  await page.getByRole('button', { name: 'Ссылка', exact: true }).click();
  const linkDialog = page.getByRole('dialog', { name: 'Добавить ссылку', exact: true });
  await expect(linkDialog.getByLabel('Текст ссылки', { exact: true })).toHaveValue('Источник');
  await linkDialog.getByLabel('Адрес ссылки', { exact: true }).fill('javascript:alert(1)');
  await linkDialog.getByRole('button', { name: 'Вставить ссылку', exact: true }).click();
  await expect(linkDialog.getByRole('alert')).toContainText('полный адрес');
  await linkDialog.getByLabel('Адрес ссылки', { exact: true }).fill('https://example.com/reading');
  await linkDialog.getByRole('button', { name: 'Вставить ссылку', exact: true }).click();
  await expect(editor.getByRole('link', { name: 'Источник', exact: true })).toHaveAttribute(
    'href',
    'https://example.com/reading',
  );
  await page.getByRole('button', { name: 'Изображения', exact: true }).click();
  const imageDialog = page.getByRole('dialog', { name: 'Добавить изображение', exact: true });
  await imageDialog.getByLabel('Прикрепить тестовый файл', { exact: true }).setInputFiles({
    name: 'bad.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg onload="window.arhivInjected=true"/>'),
  });
  await expect(imageDialog.getByRole('alert')).toContainText('PNG, JPEG, WebP или GIF');
  await imageDialog.getByLabel('Прикрепить тестовый файл', { exact: true }).setInputFiles({
    name: 'example.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(imageDialog.getByText('example.png', { exact: true })).toBeVisible();
  await imageDialog.getByLabel('Подпись изображения', { exact: true }).fill('<img src=x onerror=alert(1)>');
  await imageDialog.getByRole('button', { name: 'Вставить изображение', exact: true }).click();
  await expect(editor.locator('figure')).toContainText('<img src=x onerror=alert(1)>');
  await expect(editor.locator('img, iframe, script, object, embed')).toHaveCount(0);
  await page.getByRole('button', { name: 'Опубликовать', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Работа опубликована', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Открыть работу', exact: true }).click();
  await expect(
    page.locator('.reading-sheet').getByRole('link', { name: 'Источник', exact: true }),
  ).toHaveAttribute('href', 'https://example.com/reading');
  await expect(page.locator('.reading-sheet')).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('.reading-sheet img, .reading-sheet iframe, .reading-sheet object')).toHaveCount(
    0,
  );
  expect(await page.evaluate(() => (globalThis as Record<string, unknown>).arhivInjected)).toBeUndefined();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('iVBORw0KGgoAAAANS');
  expect(external).toEqual([]);
});

test('rich HTML paste and drop are cancelled and kept as literal plain text after reload', async ({
  page,
}) => {
  await page.goto('./#/article/new');
  const editor = page.getByRole('textbox', { name: 'Содержание статьи', exact: true });
  await editor.focus();
  const literal = '**Буквальный текст** <img src=x onerror="window.arhivInjected=true">';
  const pasteWasCancelled = await editor.evaluate((element, value) => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    data.setData('text/html', '<img src="https://example.com/tracker" onerror="window.arhivInjected=true">');
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data });
    // Firefox intentionally empties constructor-supplied ClipboardEvent data.
    // Supply the synthetic payload explicitly; the application still handles
    // the real paste event, cancels HTML and persists only its plain-text data.
    if (event.clipboardData?.getData('text/plain') !== value)
      Object.defineProperty(event, 'clipboardData', { value: data });
    return !element.dispatchEvent(event);
  }, literal);
  expect(pasteWasCancelled).toBe(true);
  await expect(editor).toContainText(literal);
  await expect(editor.locator('img, script, iframe, strong, b')).toHaveCount(0);
  await page.reload();
  await expect(editor).toContainText(literal);
  await expect(editor.locator('img, script, iframe, strong, b')).toHaveCount(0);
  await editor.focus();
  const dropWasCancelled = await editor.evaluate((element) => {
    const data = new DataTransfer();
    data.setData('text/plain', '<script>window.arhivInjected=true</script>');
    data.setData('text/html', '<script>window.arhivInjected=true</script>');
    const event = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data });
    if (event.dataTransfer?.getData('text/plain') !== data.getData('text/plain'))
      Object.defineProperty(event, 'dataTransfer', { value: data });
    return !element.dispatchEvent(event);
  });
  expect(dropWasCancelled).toBe(true);
  await expect(editor).toContainText('<script>window.arhivInjected=true</script>');
  expect(await page.evaluate(() => (globalThis as Record<string, unknown>).arhivInjected)).toBeUndefined();
});

test('article starts with a visible writing hint and requires an explicit saved author', async ({ page }) => {
  await page.goto('./#/article/new');
  const editor = page.getByRole('textbox', { name: 'Содержание статьи', exact: true });
  const author = page.getByLabel('Автор', { exact: true });
  await expect(author).toHaveValue('');
  await expect(author.locator('option:checked')).toHaveText('Выберите автора');
  expect(
    await editor.evaluate((element) => {
      const content = getComputedStyle(element, '::before').content;
      // Firefox preserves attr() in the computed serialization of generated content.
      return content === 'attr(data-placeholder)' ? element.getAttribute('data-placeholder') : content;
    }),
  ).toContain('Начните писать');
  await page.getByLabel('Заголовок', { exact: true }).fill('Явный выбор автора');
  await editor.fill('Текст статьи');
  await page.getByRole('button', { name: 'Опубликовать', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Выберите автора.');
  await expect(author).toBeFocused();
  expect((await state(page)).works).toHaveLength(createSeed().works.length);
  await author.selectOption('student-2');
  await page.reload();
  await expect(author).toHaveValue('student-2');
  await expect(editor).toHaveText('Текст статьи');
  expect(await editor.evaluate((element) => getComputedStyle(element, '::before').content)).toBe('none');
  await page.getByRole('button', { name: 'Сохранить черновик', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Черновик сохранён', exact: true })).toBeVisible();
  expect((await state(page)).works.find((work) => work.title === 'Явный выбор автора')?.authors).toEqual([
    'student-2',
  ]);
});

test('publication progresses, completes in its nested catalog and replays idempotently', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-15T12:00:00Z') });
  await addNestedCatalogs(page);
  await page.goto('./#/add?catalog=chapter');
  await prepareFile(page, 'Фоновая публикация');
  await expect(page.getByLabel('Каталог (необязательно)', { exact: true })).toHaveValue('chapter');
  await page.clock.pauseAt(new Date('2026-12-15T12:01:00Z'));
  await page.getByRole('button', { name: 'Добавить и опубликовать', exact: true }).click();
  const progress = page.getByRole('progressbar', { name: 'Демонстрационная публикация', exact: true });
  await expect(progress).toHaveAttribute('value', '0');
  const publicationURL = page.url();
  await page.clock.fastForward(700);
  expect(Number(await progress.getAttribute('value'))).toBeGreaterThan(0);
  expect(Number(await progress.getAttribute('value'))).toBeLessThan(100);
  await page.getByRole('link', { name: 'Вернуться в каталог', exact: true }).click();
  await expect(page).toHaveURL(/#\/catalog\/chapter$/);
  await page.clock.fastForward(2200);
  await page.clock.resume();
  await expect
    .poll(async () => (await state(page)).works.filter((work) => work.title === 'Фоновая публикация').length)
    .toBe(1);
  const published = (await state(page)).works.find((work) => work.title === 'Фоновая публикация')!;
  expect(published.catalogId).toBe('chapter');
  await expect(page.getByRole('heading', { name: 'Раздел 1', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Фоновая публикация', exact: true })).toBeVisible();
  await page.goto(publicationURL);
  await expect(page.getByRole('heading', { name: 'Работа опубликована', exact: true })).toBeVisible();
  await expect(page.getByLabel('Адрес работы · демо', { exact: true })).toHaveValue(
    `http://127.0.0.1:4173/arhiv-demo/#/work/${published.id}`,
  );
  await page.getByRole('button', { name: 'Копировать', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Адрес работы скопирован');
  await page.evaluate(() => {
    const key = 'arhiv-demo:publishing:v1';
    const jobs = JSON.parse(localStorage.getItem(key)!);
    jobs[0].status = 'pending';
    jobs[0].startedAt = Date.now() - 5000;
    localStorage.setItem(key, JSON.stringify(jobs));
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Работа опубликована', exact: true })).toBeVisible();
  const matching = (await state(page)).works.filter((work) => work.id === published.id);
  expect(matching).toHaveLength(1);
  expect(matching[0].versions).toHaveLength(1);
});

test('publication queue survives reload on another route without losing the source form', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-12-15T12:00:00Z') });
  await page.goto('./#/add');
  await prepareFile(page, 'После перезагрузки');
  await page.getByLabel('Описание', { exact: true }).fill('Сохранённое описание');
  await page.clock.pauseAt(new Date('2026-12-15T12:01:00Z'));
  await page.getByRole('button', { name: 'Добавить и опубликовать', exact: true }).click();
  await page.getByRole('link', { name: 'Вернуться в каталог', exact: true }).click();
  await page.reload();
  await page.clock.fastForward(2500);
  await page.clock.resume();
  await expect
    .poll(async () => (await state(page)).works.find((work) => work.title === 'После перезагрузки')?.status)
    .toBe('ready');
  const work = (await state(page)).works.find((item) => item.title === 'После перезагрузки')!;
  expect(work.description).toBe('Сохранённое описание');
  expect(work.versions[0].file?.name).toBe('portfolio.zip');
  expect(work.trustedDemo).toBe(false);
});

test('storage error preserves inputs and permits a retry after recovery', async ({ page }) => {
  await page.goto('./#/add');
  await prepareFile(page, 'Сохранить введённые данные');
  await page.getByLabel('Описание', { exact: true }).fill('Описание не должно потеряться');
  await page.goto('./#/system/storage');
  await page.getByLabel('Недостаточно места для новых работ', { exact: true }).check();
  await page.goto('./#/add');
  await expect(page.getByLabel('Название работы', { exact: true })).toHaveValue('Сохранить введённые данные');
  await expect(page.getByLabel('Описание', { exact: true })).toHaveValue('Описание не должно потеряться');
  await page.getByRole('button', { name: 'Добавить и опубликовать', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Недостаточно места', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Вернуться к параметрам', exact: true }).click();
  await expect(page.getByLabel('Название работы', { exact: true })).toHaveValue('Сохранить введённые данные');
  await page.goto('./#/system/storage');
  await page.getByLabel('Недостаточно места для новых работ', { exact: true }).uncheck();
  await page.goto('./#/add');
  await page.getByRole('button', { name: 'Добавить и опубликовать', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Работа опубликована', exact: true })).toBeVisible();
  const work = (await state(page)).works.find((item) => item.title === 'Сохранить введённые данные');
  expect(work?.description).toBe('Описание не должно потеряться');
  expect(work?.versions[0].file?.name).toBe('portfolio.zip');
});
