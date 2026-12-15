import { expect, test, type Page } from '@playwright/test';
import oldState from '../fixtures/published-v1.json' with { type: 'json' };
import { createSeed } from '../../src/data/seed';
import type { DemoState } from '../../src/data/schema';

const key = 'arhiv-demo:v1';
const read = (page: Page): Promise<DemoState> =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), key);
function treeSeed() {
  const state = createSeed();
  state.catalogs = [
    { id: 'a', name: 'История', parentId: '' },
    { id: 'a1', name: '2026', parentId: 'a' },
    { id: 'a11', name: 'Проекты', parentId: 'a1' },
    { id: 'b', name: 'Информатика', parentId: '' },
    { id: 'b1', name: 'ИС-101', parentId: 'b' },
  ];
  state.navigation.expandedCatalogIds = ['a', 'a1', 'b'];
  state.works[0].catalogId = 'a11';
  state.works[1].catalogId = 'a';
  state.assignments[0].catalogId = 'a';
  return state;
}
async function seed(page: Page, state: unknown) {
  await page.addInitScript(
    ({ key, state }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(state));
    },
    { key, state },
  );
}
async function create(page: Page, name: string, parent = '') {
  await page.locator('.sidebar').getByRole('button', { name: 'Создать каталог', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Создать каталог', exact: true });
  await dialog.getByLabel('Название каталога', { exact: true }).fill(name);
  await dialog.getByLabel('Расположение', { exact: true }).selectOption(parent);
  await dialog.getByRole('button', { name: 'Создать каталог', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
  return (await read(page)).catalogs.find((item) => item.name === name)!.id;
}

test('clean library exposes only All works and plus creates the first empty catalog', async ({ page }) => {
  await page.goto('./#/library');
  const library = page.locator('.sidebar .nav-section').first();
  await expect(library.getByRole('link')).toHaveText(['Все работы']);
  await expect(library.locator('.catalog-tree-item')).toHaveCount(0);
  const id = await create(page, 'Первый каталог');
  await expect(page.getByRole('heading', { name: 'В каталоге пока нет работ', exact: true })).toBeVisible();
  await expect(library.getByRole('link')).toHaveText(['Все работы', 'Первый каталог']);
  await page.reload();
  expect((await read(page)).catalogs).toEqual([{ id, name: 'Первый каталог', parentId: '' }]);
  await expect(library.getByRole('link', { name: 'Первый каталог', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('new third-level catalog opens its ancestors and displays the full path in selectors and breadcrumbs', async ({
  page,
}) => {
  await page.goto('./#/library');
  const root = await create(page, 'История');
  const year = await create(page, '2026', root);
  await create(page, 'Проекты', year);
  const nav = page.locator('.sidebar');
  await expect(nav.getByRole('button', { name: 'Свернуть каталог: История', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(nav.getByRole('button', { name: 'Свернуть каталог: 2026', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(page.getByRole('navigation', { name: 'Расположение каталога' })).toContainText('История');
  await nav.getByRole('button', { name: 'Создать каталог', exact: true }).click();
  await expect(
    page.getByRole('dialog').getByRole('option', { name: 'История / 2026 / Проекты', exact: true }),
  ).toHaveCount(1);
  await page.keyboard.press('Escape');
  const positions = await nav
    .locator('.catalog-tree-link > svg')
    .evaluateAll((elements) => elements.map((e) => e.getBoundingClientRect().x));
  expect(positions[1] - positions[0]).toBe(12);
  expect(positions[2] - positions[1]).toBe(12);
});

test('catalog and section expansion are independent, persistent, and keyboard operable', async ({ page }) => {
  await seed(page, treeSeed());
  await page.goto('./#/library');
  const nav = page.locator('.sidebar');
  await nav.getByRole('button', { name: 'Свернуть каталог: 2026', exact: true }).click();
  await expect(nav.getByRole('link', { name: 'Проекты', exact: true })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'ИС-101', exact: true })).toBeVisible();
  await nav.getByRole('button', { name: 'Свернуть каталог: История', exact: true }).click();
  await page.reload();
  await expect(nav.getByRole('link', { name: '2026', exact: true })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'ИС-101', exact: true })).toBeVisible();
  const history = nav.getByRole('link', { name: 'История', exact: true });
  await history.focus();
  await page.keyboard.press('ArrowRight');
  await expect(nav.getByRole('link', { name: '2026', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Проекты', exact: true })).toHaveCount(0);
  await nav.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await nav.getByRole('button', { name: 'Организация', exact: true }).click();
  await expect(nav.getByRole('link', { name: 'Ученики', exact: true })).toBeVisible();
  await nav.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await expect(nav.getByRole('link', { name: 'ИС-101', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Проекты', exact: true })).toHaveCount(0);
});

test('right-click context menu renames and moves a subtree, excluding itself and descendants', async ({
  page,
}) => {
  await seed(page, treeSeed());
  await page.goto('./#/library');
  const nav = page.locator('.sidebar');
  await nav.getByRole('link', { name: '2026', exact: true }).click({ button: 'right' });
  await page
    .getByRole('group', { name: 'Действия с каталогом: 2026' })
    .getByRole('button', { name: 'Переименовать', exact: true })
    .click();
  await page.getByRole('dialog').getByLabel('Название каталога').fill('Учебный год');
  await page.getByRole('dialog').getByRole('button', { name: 'Сохранить', exact: true }).click();
  await nav.getByRole('link', { name: 'Учебный год', exact: true }).focus();
  await page.keyboard.press('Shift+F10');
  await page
    .getByRole('group', { name: 'Действия с каталогом: Учебный год' })
    .getByRole('button', { name: 'Переместить каталог', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Переместить каталог', exact: true });
  await expect(dialog.locator('option[value="a1"],option[value="a11"]')).toHaveCount(0);
  await dialog.getByLabel('Расположение').selectOption('b');
  await dialog.getByRole('button', { name: 'Переместить', exact: true }).click();
  const state = await read(page);
  expect(state.catalogs.find((c) => c.id === 'a1')?.parentId).toBe('b');
  expect(state.catalogs.find((c) => c.id === 'a11')?.parentId).toBe('a1');
  expect(state.works[0].catalogId).toBe('a11');
  await expect(nav.getByRole('link', { name: 'Проекты', exact: true })).toHaveAttribute(
    'title',
    'Информатика / Учебный год / Проекты',
  );
});

test('deleting a parent keeps works and nested branches; undo restores the exact references', async ({
  page,
}) => {
  const original = treeSeed();
  await seed(page, original);
  await page.goto('./#/catalog/a');
  await page.getByRole('button', { name: 'Действия с каталогом', exact: true }).click();
  await page.getByRole('button', { name: 'Удалить каталог', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Работы останутся');
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить каталог', exact: true }).click();
  let state = await read(page);
  expect(state.works.map((w) => w.id)).toEqual(original.works.map((w) => w.id));
  expect(state.catalogs.find((c) => c.id === 'a1')?.parentId).toBe('');
  expect(state.catalogs.find((c) => c.id === 'a11')?.parentId).toBe('a1');
  expect(state.works.find((w) => w.id === 'peter')?.catalogId).toBe('');
  await page.getByRole('status').getByRole('button', { name: 'Отменить', exact: true }).click();
  state = await read(page);
  expect(state.works).toEqual(original.works);
  expect(state.assignments).toEqual(original.assignments);
  await page.reload();
  await expect(page.locator('.sidebar').getByRole('link', { name: 'Проекты', exact: true })).toHaveAttribute(
    'title',
    'История / 2026 / Проекты',
  );
});

test('bulk move affects only selected works and retains versions, type and nonselected locations', async ({
  page,
}) => {
  const original = treeSeed();
  await seed(page, original);
  await page.goto('./#/library');
  await page.getByRole('button', { name: 'Список', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Выбрать: Интерактивная карта', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Выбрать: Реформы Петра I', exact: true }).check();
  expect(
    await page
      .getByRole('checkbox', { name: 'Выбрать все работы', exact: true })
      .evaluate((input: HTMLInputElement) => input.indeterminate),
  ).toBe(true);
  await page.getByRole('button', { name: 'Переместить', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Каталог', { exact: true }).selectOption('b1');
  await dialog.getByRole('button', { name: 'Переместить', exact: true }).click();
  const state = await read(page);
  for (const work of state.works) {
    const old = original.works.find((w) => w.id === work.id)!;
    expect(work).toEqual(['history', 'peter'].includes(work.id) ? { ...old, catalogId: 'b1' } : old);
  }
  await page.reload();
  expect((await read(page)).works.find((w) => w.id === 'history')?.catalogId).toBe('b1');
});

test('changing filters clears stale selection and bulk access changes only visible selected works', async ({
  page,
}) => {
  const initial = createSeed();
  await seed(page, initial);
  await page.goto('./#/library');
  await page.getByRole('checkbox', { name: 'Выбрать: Реформы Петра I', exact: true }).check();
  await page.getByRole('button', { name: 'Фильтры', exact: true }).click();
  await page.getByLabel('Тип работы', { exact: true }).selectOption('site');
  await page.getByRole('button', { name: 'Показать работы', exact: true }).click();
  await expect(page.locator('.bulk-bar')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Выбрать: Интерактивная карта', exact: true }).check();
  await page.getByRole('button', { name: 'Закрыть обновления', exact: true }).click();
  const state = await read(page);
  expect(state.works.find((work) => work.id === 'history')!.updatesAllowed).toBe(false);
  expect(state.works.filter((work) => work.id !== 'history')).toEqual(
    initial.works.filter((work) => work.id !== 'history'),
  );
  expect(state.works.find((work) => work.id === 'history')!.versions).toEqual(
    initial.works.find((work) => work.id === 'history')!.versions,
  );
  await page.reload();
  expect((await read(page)).works.find((work) => work.id === 'history')!.updatesAllowed).toBe(false);
});

test('type, favorite, status and assignment filters apply together, cancel cleanly and reset completely', async ({
  page,
}) => {
  await page.goto('./#/library');
  await page.getByRole('button', { name: 'Фильтры', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Тип работы', { exact: true }).selectOption('site');
  await dialog.getByLabel('Статус', { exact: true }).selectOption('ready');
  await dialog.getByRole('checkbox', { name: 'Только избранное', exact: true }).check();
  await dialog.getByLabel('Задание', { exact: true }).selectOption('history-project');
  await dialog.getByRole('button', { name: 'Показать работы', exact: true }).click();
  await expect(page.locator('.work-card')).toHaveCount(1);
  await expect(page.locator('.work-card')).toHaveAttribute('aria-label', 'Интерактивная карта');
  await page.reload();
  await expect(page.locator('.work-card')).toHaveCount(1);
  await page.getByRole('button', { name: /^Фильтры/ }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Тип работы', { exact: true }).selectOption('document');
  await page.keyboard.press('Escape');
  await expect(page.locator('.work-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Сбросить фильтры', exact: true }).click();
  await expect(page.locator('.work-card')).toHaveCount(15);
  expect(new URL(page.url()).hash).toBe('#/library');
  await page.getByRole('button', { name: 'Фильтры', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Тип работы', { exact: true }).selectOption('document');
  await page.getByRole('button', { name: 'Показать работы', exact: true }).click();
  await expect(page.locator('.work-card')).toHaveCount(1);
  await expect(page.locator('.work-card')).toHaveAttribute('aria-label', 'Линейная алгебра');
});

test('old published v1 payload upgrades without erasing any existing user entity', async ({ page }) => {
  await seed(page, oldState);
  await page.goto('./#/library');
  await expect(
    page.getByRole('link', { name: 'Сохранённая пользователем работа', exact: true }).first(),
  ).toBeVisible();
  await page
    .locator('.sidebar')
    .getByRole('link', { name: 'Мой каталог', exact: true })
    .click({ button: 'right' });
  await page
    .getByRole('group', { name: 'Действия с каталогом: Мой каталог' })
    .getByRole('button', { name: 'Переименовать', exact: true })
    .click();
  await page.getByRole('dialog').getByLabel('Название каталога').fill('Мой сохранённый каталог');
  await page.getByRole('dialog').getByRole('button', { name: 'Сохранить', exact: true }).click();
  const state = await read(page);
  expect(state.works).toEqual(oldState.works.map((work) => ({ ...work, participantComments: {} })));
  expect(state.groups).toEqual(oldState.groups);
  expect(state.assignments).toEqual(oldState.assignments);
  expect(state.students).toEqual(oldState.students);
  expect(state.settings.notifyResources).toBe(false);
  expect(state.settings.gigaChat).toBe(true);
  await page.reload();
  await expect(
    page.locator('.sidebar').getByRole('link', { name: 'Мой сохранённый каталог', exact: true }),
  ).toBeVisible();
});

test('malformed storage keeps its original bytes in a recovery copy before any new save', async ({
  page,
}) => {
  const broken = '{"schemaVersion":1,"works":["user data retained"';
  await page.addInitScript(({ key, broken }) => localStorage.setItem(key, broken), { key, broken });
  await page.goto('./#/library');
  await create(page, 'Новая папка');
  const copies = await page.evaluate(
    (key) =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith(`${key}:recovery:`))
        .map((k) => localStorage.getItem(k)),
    key,
  );
  expect(copies).toEqual([broken]);
});

test('invalid cross-tab event does not replace valid visible user data', async ({ page }) => {
  await seed(page, treeSeed());
  await page.goto('./#/library');
  await page.evaluate(
    (key) => window.dispatchEvent(new StorageEvent('storage', { key, newValue: 'broken' })),
    key,
  );
  await expect(page.locator('.sidebar').getByRole('link', { name: 'История', exact: true })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Данные другой вкладки');
  expect((await read(page)).catalogs).toEqual(treeSeed().catalogs);
});

for (const width of [390, 768])
  test(`mobile/tablet catalog navigation, nested menus and modal scroll locks at ${width}`, async ({
    page,
  }) => {
    await seed(page, treeSeed());
    await page.setViewportSize({ width, height: 844 });
    await page.goto('./#/library');
    await page.getByRole('button', { name: 'Открыть меню', exact: true }).click();
    let dialog = page.getByRole('dialog', { name: 'Навигация', exact: true });
    await dialog.getByRole('button', { name: 'Свернуть каталог: История', exact: true }).click();
    await expect(dialog.getByRole('link', { name: 'Проекты', exact: true })).toHaveCount(0);
    await expect(dialog.getByRole('link', { name: 'ИС-101', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Действия с каталогом: Информатика', exact: true }).click();
    await page
      .getByRole('group', { name: 'Действия с каталогом: Информатика' })
      .getByRole('button', { name: 'Создать вложенный каталог', exact: true })
      .click();
    const createDialog = page.getByRole('dialog', { name: 'Создать каталог', exact: true });
    await createDialog.getByLabel('Название каталога').fill('Мобильная папка');
    await createDialog.getByRole('button', { name: 'Создать каталог', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Мобильная папка', exact: true })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole('button', { name: 'Открыть меню', exact: true }).click();
    dialog = page.getByRole('dialog', { name: 'Навигация', exact: true });
    await dialog.getByRole('link', { name: 'ИС-101', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'ИС-101', exact: true })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

test('menus close on Tab and opening the filter drawer does not shift the underlying layout', async ({
  page,
}) => {
  await page.goto('./#/library');
  const main = page.locator('.main-content');
  const before = await main.boundingBox();
  await page.getByRole('button', { name: 'Действия: Интерактивная карта', exact: true }).click();
  await page.keyboard.press('End');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('group', { name: 'Действия: Интерактивная карта', exact: true })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Фильтры', exact: true }).click();
  const after = await main.boundingBox();
  expect(after?.x).toBe(before?.x);
  expect(after?.width).toBe(before?.width);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Фильтры', exact: true })).toBeFocused();
});

test('sidebar section expansion and compact preference survive navigation within the same shell', async ({
  page,
}) => {
  await page.goto('./#/library');
  const nav = page.locator('.sidebar');
  await nav.getByRole('button', { name: 'Организация', exact: true }).click();
  await nav.getByRole('link', { name: 'Группы', exact: true }).click();
  await expect(nav.getByRole('button', { name: 'Библиотека', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(nav.getByRole('button', { name: 'Организация', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await nav.getByRole('button', { name: 'Свернуть меню', exact: true }).click();
  await page.getByRole('link', { name: 'ARHIV — все работы', exact: true }).first().click();
  await expect(page.locator('.app-shell')).toHaveClass(/sidebar-compact/);
});

test('moving a root catalog initially selects the real root and accepts unchanged location', async ({
  page,
}) => {
  await seed(page, treeSeed());
  await page.goto('./#/catalog/a');
  await page.getByRole('button', { name: 'Действия с каталогом', exact: true }).click();
  await page.getByRole('button', { name: 'Переместить каталог', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Переместить каталог', exact: true });
  await expect(dialog.getByLabel('Расположение', { exact: true })).toHaveValue('');
  await dialog.getByRole('button', { name: 'Переместить', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect((await read(page)).catalogs.find((c) => c.id === 'a')?.parentId).toBe('');
});
