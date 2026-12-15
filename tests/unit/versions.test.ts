import { describe, expect, it } from 'vitest';
import { createSeed } from '../../src/data/seed';
import { duplicateWorks, mergeDuplicateWorks, undoMerge } from '../../src/data/versions';

function fixture() {
  const state = createSeed();
  const target = state.works[0];
  target.versions.at(-1)!.file!.digest = 'a'.repeat(64);
  const duplicate = structuredClone(target);
  duplicate.id = 'duplicate';
  duplicate.number = 'ARH-001100';
  duplicate.title = 'Повторная запись';
  duplicate.comment = 'Отдельная заметка';
  duplicate.participantComments = { 'student-1': 'Заметка в дубле' };
  state.works.push(duplicate);
  return state;
}
describe('Explicit merging of duplicate records', () => {
  it('only offers matching approved content with the same participants and assignment', () => {
    const state = fixture();
    const target = state.works[0];
    expect(duplicateWorks(state, target).map((w) => w.id)).toEqual(['duplicate']);
    const last = state.works.at(-1)!;
    last.authors = ['student-5'];
    expect(duplicateWorks(state, target)).toEqual([]);
    last.authors = [...target.authors];
    last.status = 'blocked';
    expect(duplicateWorks(state, target)).toEqual([]);
  });
  it('keeps the active version, combines histories and notes, and retains original duplicates in trash', () => {
    const state = fixture();
    const original = structuredClone(state.works);
    const active = state.works[0].activeVersion;
    const snapshot = mergeDuplicateWorks(state, 'history', ['duplicate']);
    expect(state.works[0].activeVersion).toBe(active);
    expect(state.works[0].versions).toHaveLength(4);
    expect(new Set(state.works[0].versions.map((v) => v.id)).size).toBe(4);
    expect(state.works[0].comment).toContain('Отдельная заметка');
    expect(state.works[0].participantComments['student-1']).toContain('Заметка в дубле');
    expect(state.works.at(-1)).toEqual({ ...original.at(-1), deletedAt: expect.any(String) });
    undoMerge(state, snapshot);
    expect(state.works).toEqual(original);
  });
  it('does not silently overwrite later edits when undoing', () => {
    const state = fixture();
    const snapshot = mergeDuplicateWorks(state, 'history', ['duplicate']);
    state.works[0].comment = 'Новая заметка после объединения';
    expect(() => undoMerge(state, snapshot)).toThrow('изменились');
    expect(state.works[0].comment).toBe('Новая заметка после объединения');
  });
  it('rejects a stale or unrelated source before changing any work', () => {
    const state = fixture();
    const before = JSON.stringify(state);
    expect(() => mergeDuplicateWorks(state, 'history', ['peter'])).toThrow('Выберите записи');
    expect(JSON.stringify(state)).toBe(before);
  });
});
