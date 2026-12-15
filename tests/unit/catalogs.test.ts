import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createSeed } from '../../src/data/seed';
import { parseState } from '../../src/data/operations';
import {
  catalogOptions,
  catalogPath,
  createCatalog,
  descendantIds,
  moveCatalog,
  moveWorks,
  removeCatalog,
  renameCatalog,
  restoreCatalog,
} from '../../src/data/catalogs';

describe('Catalog ownership and hierarchy', () => {
  it('starts without any automatic user catalogs', () => expect(createSeed().catalogs).toEqual([]));
  it('creates three real levels, reveals ancestors and preserves sibling branch expansion', () => {
    const state = createSeed();
    const root = createCatalog(state, 'История', '');
    const year = createCatalog(state, '2026', root);
    const project = createCatalog(state, 'Проекты', year);
    const other = createCatalog(state, 'Практика', '');
    createCatalog(state, 'ИС-101', other);
    expect(catalogPath(state.catalogs, project).map((c) => c.name)).toEqual(['История', '2026', 'Проекты']);
    expect(catalogOptions(state.catalogs).map((c) => [c.catalog.name, c.depth])).toEqual([
      ['История', 0],
      ['2026', 1],
      ['Проекты', 2],
      ['Практика', 0],
      ['ИС-101', 1],
    ]);
    expect(state.navigation.expandedCatalogIds).toEqual(expect.arrayContaining([root, year, other]));
  });
  it('rejects duplicate names in a parent but permits the same name under another parent', () => {
    const state = createSeed();
    const a = createCatalog(state, 'A', '');
    const b = createCatalog(state, 'B', '');
    createCatalog(state, 'Проекты', a);
    expect(() => createCatalog(state, '  проекты  ', a)).toThrow('уже есть');
    expect(() => createCatalog(state, 'Проекты', b)).not.toThrow();
  });
  it('moves an entire subtree, keeps work identity and rejects cycles before modifying anything', () => {
    const state = createSeed();
    const a = createCatalog(state, 'A', '');
    const b = createCatalog(state, 'B', a);
    const c = createCatalog(state, 'C', b);
    const target = createCatalog(state, 'D', '');
    state.works[0].catalogId = c;
    const versions = structuredClone(state.works[0].versions);
    const before = JSON.stringify(state);
    expect(() => moveCatalog(state, a, c)).toThrow('во вложенный');
    expect(JSON.stringify(state)).toBe(before);
    expect(() => moveCatalog(state, b, b)).toThrow('в себя');
    moveCatalog(state, b, target);
    expect(catalogPath(state.catalogs, c).map((item) => item.name)).toEqual(['D', 'B', 'C']);
    expect(state.works[0].catalogId).toBe(c);
    expect(state.works[0].versions).toEqual(versions);
  });
  it('rejects a stale parent and a destination sibling name conflict', () => {
    const state = createSeed();
    const a = createCatalog(state, 'A', '');
    const b = createCatalog(state, 'B', '');
    const child = createCatalog(state, 'A', b);
    expect(() => moveCatalog(state, child, 'missing')).toThrow('больше не существует');
    expect(() => moveCatalog(state, child, '')).toThrow('уже есть');
    expect(() => renameCatalog(state, b, 'a')).toThrow('уже есть');
    expect(state.catalogs.find((item) => item.id === child)?.parentId).toBe(b);
    expect(descendantIds(state.catalogs, a)).toEqual(new Set([a]));
  });
  it('deletes only the catalog, promotes immediate children, preserves all works and reverses the action', () => {
    const state = createSeed();
    const a = createCatalog(state, 'A', '');
    const b = createCatalog(state, 'B', a);
    const c = createCatalog(state, 'C', b);
    state.works[0].catalogId = a;
    state.works[1].catalogId = c;
    state.assignments[0].catalogId = a;
    const beforeWorks = structuredClone(state.works);
    const beforeAssignments = structuredClone(state.assignments);
    const saved = removeCatalog(state, a);
    expect(state.catalogs.find((item) => item.id === b)?.parentId).toBe('');
    expect(state.catalogs.find((item) => item.id === c)?.parentId).toBe(b);
    expect(state.works.map((item) => item.id)).toEqual(beforeWorks.map((item) => item.id));
    expect(state.works.map((item) => item.deletedAt)).toEqual(beforeWorks.map((item) => item.deletedAt));
    expect(state.works[0].catalogId).toBe('');
    expect(state.assignments[0].catalogId).toBe('');
    restoreCatalog(state, saved);
    expect(state.works).toEqual(beforeWorks);
    expect(state.assignments).toEqual(beforeAssignments);
    expect(catalogPath(state.catalogs, c).map((item) => item.id)).toEqual([a, b, c]);
  });
  it('does not undo a later user move while restoring a deleted catalog', () => {
    const state = createSeed();
    const a = createCatalog(state, 'A', '');
    const b = createCatalog(state, 'B', '');
    state.works[0].catalogId = a;
    const saved = removeCatalog(state, a);
    moveWorks(state, [state.works[0].id], b);
    restoreCatalog(state, saved);
    expect(state.works[0].catalogId).toBe(b);
  });
  it('bulk movement changes only selected non-deleted catalog references', () => {
    const state = createSeed();
    const target = createCatalog(state, 'Архив', '');
    const before = structuredClone(state.works);
    moveWorks(state, ['history', 'peter', 'deleted'], target);
    for (const work of state.works) {
      const previous = before.find((item) => item.id === work.id)!;
      expect(work).toEqual(
        ['history', 'peter'].includes(work.id) ? { ...previous, catalogId: target } : previous,
      );
    }
  });
  it('keeps orphaned and cyclic old catalog records reachable without infinite recursion', () => {
    const catalogs = [
      { id: 'a', name: 'A', parentId: 'b' },
      { id: 'b', name: 'B', parentId: 'a' },
      { id: 'c', name: 'C', parentId: 'missing' },
    ];
    expect(new Set(catalogOptions(catalogs).map((item) => item.catalog.id))).toEqual(
      new Set(['a', 'b', 'c']),
    );
    expect(catalogPath(catalogs, 'a')).toHaveLength(2);
  });
});

describe('Published v1 migration', () => {
  it('preserves every existing user entity and preference without reset', () => {
    const raw = readFileSync(new URL('../fixtures/published-v1.json', import.meta.url), 'utf8');
    const old = JSON.parse(raw);
    const parsed = parseState(raw);
    expect(parsed.recovered).toBe(false);
    expect(parsed.state.catalogs).toEqual(old.catalogs);
    expect(parsed.state.works).toEqual(
      old.works.map((work: object) => ({ ...work, participantComments: {} })),
    );
    for (const key of [
      'groups',
      'students',
      'assignments',
      'events',
      'notifications',
      'runtime',
      'pendingDeletes',
    ] as const)
      expect(parsed.state[key]).toEqual(old[key]);
    expect(parsed.state.settings).toEqual({
      ...old.settings,
      notifyResources: false,
      notifyRecovery: false,
      gigaChat: true,
    });
    expect(parsed.state.navigation).toEqual({ expandedCatalogIds: [] });
    expect(parseState(JSON.stringify(parsed.state))).toEqual(parsed);
  });
});

it('undo preserves a later hierarchy change instead of introducing a cycle', () => {
  const state = createSeed();
  const b = createCatalog(state, 'B', '');
  const a = createCatalog(state, 'A', b);
  const c = createCatalog(state, 'C', a);
  const removed = removeCatalog(state, a);
  moveCatalog(state, b, c);
  restoreCatalog(state, removed);
  expect(state.catalogs.find((item) => item.id === c)?.parentId).toBe('');
  expect(state.catalogs.find((item) => item.id === b)?.parentId).toBe(c);
  expect(state.catalogs.find((item) => item.id === a)?.parentId).toBe(b);
  expect(catalogPath(state.catalogs, a).map((item) => item.id)).toEqual([c, b, a]);
});

it('a catalog deletion cannot silently produce duplicate root names', () => {
  const state = createSeed();
  createCatalog(state, 'X', '');
  const a = createCatalog(state, 'A', '');
  createCatalog(state, 'x', a);
  const original = JSON.stringify(state);
  expect(() => removeCatalog(state, a)).toThrow('В корне уже есть');
  expect(JSON.stringify(state)).toBe(original);
});
