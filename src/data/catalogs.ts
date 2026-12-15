import type { DemoState } from './schema';
import { id, logEvent } from './operations';

export type Catalog = DemoState['catalogs'][number];

export function catalogPath(catalogs: Catalog[], catalogId: string): Catalog[] {
  const path: Catalog[] = [];
  const seen = new Set<string>();
  let current = catalogs.find((catalog) => catalog.id === catalogId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = catalogs.find((catalog) => catalog.id === current!.parentId);
  }
  return path;
}

export function descendantIds(catalogs: Catalog[], catalogId: string): Set<string> {
  const result = new Set([catalogId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const catalog of catalogs) {
      if (result.has(catalog.parentId) && !result.has(catalog.id)) {
        result.add(catalog.id);
        changed = true;
      }
    }
  }
  return result;
}

// Every stored catalog stays reachable, including an orphan from an older payload.
export function catalogOptions(catalogs: Catalog[]) {
  const result: { catalog: Catalog; depth: number; path: string }[] = [];
  const seen = new Set<string>();
  function visit(catalog: Catalog, depth: number, names: string[]) {
    if (seen.has(catalog.id)) return;
    seen.add(catalog.id);
    const path = [...names, catalog.name];
    result.push({ catalog, depth, path: path.join(' / ') });
    for (const child of catalogs.filter((item) => item.parentId === catalog.id))
      visit(child, depth + 1, path);
  }
  for (const catalog of catalogs)
    if (!catalog.parentId || !catalogs.some((parent) => parent.id === catalog.parentId))
      visit(catalog, 0, []);
  for (const catalog of catalogs) if (!seen.has(catalog.id)) visit(catalog, 0, []);
  return result;
}

function validName(catalogs: Catalog[], name: string, parentId: string, except = '') {
  const next = name.trim();
  if (!next) throw new Error('Введите название каталога.');
  if (next.length > 80) throw new Error('Название должно содержать не больше 80 символов.');
  if (parentId && !catalogs.some((catalog) => catalog.id === parentId))
    throw new Error('Родительский каталог больше не существует. Выберите другое расположение.');
  if (
    catalogs.some(
      (catalog) =>
        catalog.id !== except &&
        catalog.parentId === parentId &&
        catalog.name.toLocaleLowerCase('ru') === next.toLocaleLowerCase('ru'),
    )
  )
    throw new Error('В этом расположении уже есть каталог с таким названием.');
  return next;
}

export function createCatalog(state: DemoState, name: string, parentId: string) {
  if (state.catalogs.length >= 100) throw new Error('В демонстрации можно сохранить до 100 каталогов.');
  const next = { id: id('catalog'), name: validName(state.catalogs, name, parentId), parentId };
  state.catalogs.push(next);
  revealCatalog(state, next.id);
  logEvent(state, 'Создан каталог', next.name);
  return next.id;
}

export function revealCatalog(state: DemoState, catalogId: string) {
  const ancestors = catalogPath(state.catalogs, catalogId)
    .slice(0, -1)
    .map((catalog) => catalog.id);
  state.navigation.expandedCatalogIds = [...new Set([...state.navigation.expandedCatalogIds, ...ancestors])];
}

export function renameCatalog(state: DemoState, catalogId: string, name: string) {
  const catalog = state.catalogs.find((item) => item.id === catalogId);
  if (!catalog) throw new Error('Каталог больше не существует.');
  catalog.name = validName(state.catalogs, name, catalog.parentId, catalog.id);
  logEvent(state, 'Каталог переименован', catalog.name);
}

export function moveCatalog(state: DemoState, catalogId: string, parentId: string) {
  const catalog = state.catalogs.find((item) => item.id === catalogId);
  if (!catalog) throw new Error('Каталог больше не существует.');
  if (descendantIds(state.catalogs, catalogId).has(parentId))
    throw new Error('Нельзя переместить каталог в себя или во вложенный каталог.');
  validName(state.catalogs, catalog.name, parentId, catalog.id);
  catalog.parentId = parentId;
  revealCatalog(state, catalog.id);
  logEvent(
    state,
    'Каталог перемещён',
    catalogPath(state.catalogs, catalog.id)
      .map((item) => item.name)
      .join(' / '),
  );
}

export function removeCatalog(state: DemoState, catalogId: string) {
  const catalog = state.catalogs.find((item) => item.id === catalogId);
  if (!catalog) throw new Error('Каталог больше не существует.');
  for (const child of state.catalogs.filter((item) => item.parentId === catalogId)) {
    if (
      state.catalogs.some(
        (item) =>
          item.id !== catalogId &&
          !item.parentId &&
          item.name.toLocaleLowerCase('ru') === child.name.toLocaleLowerCase('ru'),
      )
    )
      throw new Error(
        `В корне уже есть каталог «${child.name}». Переименуйте или переместите вложенный каталог перед удалением.`,
      );
  }
  const snapshot = {
    catalog: { ...catalog },
    children: state.catalogs.filter((item) => item.parentId === catalogId).map((item) => item.id),
    works: state.works.filter((item) => item.catalogId === catalogId).map((item) => item.id),
    assignments: state.assignments.filter((item) => item.catalogId === catalogId).map((item) => item.id),
    expanded: state.navigation.expandedCatalogIds.includes(catalogId),
  };
  state.catalogs = state.catalogs.filter((item) => item.id !== catalogId);
  for (const child of state.catalogs) if (child.parentId === catalogId) child.parentId = '';
  for (const work of state.works) if (work.catalogId === catalogId) work.catalogId = '';
  for (const assignment of state.assignments)
    if (assignment.catalogId === catalogId) assignment.catalogId = '';
  state.navigation.expandedCatalogIds = state.navigation.expandedCatalogIds.filter(
    (item) => item !== catalogId,
  );
  logEvent(state, 'Каталог удалён', `${catalog.name}. Работы сохранены.`);
  return snapshot;
}

export function restoreCatalog(state: DemoState, snapshot: ReturnType<typeof removeCatalog>) {
  if (state.catalogs.some((catalog) => catalog.id === snapshot.catalog.id)) return;
  const parentId = state.catalogs.some((catalog) => catalog.id === snapshot.catalog.parentId)
    ? snapshot.catalog.parentId
    : '';
  validName(state.catalogs, snapshot.catalog.name, parentId);
  state.catalogs.push({ ...snapshot.catalog, parentId });
  for (const child of state.catalogs)
    if (
      snapshot.children.includes(child.id) &&
      !child.parentId &&
      !descendantIds(state.catalogs, child.id).has(snapshot.catalog.id)
    )
      child.parentId = snapshot.catalog.id;
  for (const work of state.works)
    if (snapshot.works.includes(work.id) && !work.catalogId) work.catalogId = snapshot.catalog.id;
  for (const assignment of state.assignments)
    if (snapshot.assignments.includes(assignment.id) && !assignment.catalogId)
      assignment.catalogId = snapshot.catalog.id;
  if (snapshot.expanded) state.navigation.expandedCatalogIds.push(snapshot.catalog.id);
  revealCatalog(state, snapshot.catalog.id);
}

export function moveWorks(state: DemoState, workIds: string[], catalogId: string) {
  if (catalogId && !state.catalogs.some((catalog) => catalog.id === catalogId))
    throw new Error('Каталог больше не существует. Выберите другое расположение.');
  const previous = state.works
    .filter((work) => workIds.includes(work.id) && !work.deletedAt)
    .map((work) => ({ id: work.id, catalogId: work.catalogId }));
  if (!previous.length) throw new Error('Выбранные работы больше недоступны.');
  for (const work of state.works)
    if (previous.some((item) => item.id === work.id)) work.catalogId = catalogId;
  logEvent(state, 'Работы перемещены', `Количество: ${previous.length}`);
  return previous;
}
