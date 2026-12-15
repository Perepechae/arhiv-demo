import { describe, expect, it } from 'vitest';
import {
  addVersion,
  approveWorks,
  createWork,
  inspectFile,
  restoreWorks,
  trashWorks,
} from '../../src/data/operations';
import { createSeed } from '../../src/data/seed';
import type { FileMeta } from '../../src/data/schema';

const changedFile: FileMeta = {
  name: 'revised.zip',
  size: 1024,
  type: 'application/zip',
  digest: 'c'.repeat(64),
};

describe('Reception and student workflow invariants', () => {
  it('keeps the approved version active while a new version awaits review', () => {
    const state = createSeed();
    addVersion(state, 'history', 'student-1', changedFile, 'New source list');
    const work = state.works.find((item) => item.id === 'history')!;
    expect(work.activeVersion).toBe('history-v2');
    expect(work.status).toBe('ready');
    expect(work.versions.at(-1)?.status).toBe('checking');
  });
  it('rejects duplicate bytes even if the filename changes', () => {
    const state = createSeed();
    addVersion(state, 'history', 'student-1', changedFile, 'Changed');
    expect(() =>
      addVersion(state, 'history', 'student-1', { ...changedFile, name: 'different-name.zip' }, 'Repeated'),
    ).toThrow('уже был отправлен');
    expect(state.works.find((item) => item.id === 'history')?.versions).toHaveLength(3);
  });
  it('denies access to another student’s work', () => {
    expect(() => addVersion(createSeed(), 'history', 'student-3', changedFile, 'Not mine')).toThrow('Доступ');
  });
  it('denies revoked student access and closed assignments', () => {
    const revoked = createSeed();
    revoked.students[0].revoked = true;
    expect(() => addVersion(revoked, 'history', 'student-1', changedFile, '')).toThrow('Доступ');
    const disabled = createSeed();
    disabled.assignments[0].status = 'disabled';
    expect(() => addVersion(disabled, 'history', 'student-1', changedFile, '')).toThrow('закрыты');
  });
  it('honors creator-only update rights without limiting the team size', () => {
    const state = createSeed();
    state.works[0].updatePolicy = 'creator';
    expect(() => addVersion(state, 'history', 'student-2', changedFile, '')).toThrow('только создатель');
    addVersion(state, 'history', 'student-1', changedFile, 'Allowed');
    expect(state.works[0].versions).toHaveLength(3);
  });
  it('excludes blocked and checking submissions from bulk approval', () => {
    const state = createSeed();
    expect(approveWorks(state, ['incoming-map', 'incoming-pdf', 'unsafe'])).toBe(1);
    expect(state.works.find((work) => work.id === 'incoming-map')?.status).toBe('ready');
    expect(state.works.find((work) => work.id === 'incoming-pdf')?.status).toBe('checking');
    expect(state.works.find((work) => work.id === 'unsafe')?.status).toBe('blocked');
    expect(() => approveWorks(state, ['unsafe'])).toThrow('нет версий');
  });
  it('preserves quarantine status through trash and restoration', () => {
    const state = createSeed();
    trashWorks(state, ['unsafe']);
    restoreWorks(state, ['unsafe']);
    const work = state.works.find((item) => item.id === 'unsafe')!;
    expect(work.deletedAt).toBeNull();
    expect(work.status).toBe('blocked');
    expect(work.versions.at(-1)?.status).toBe('blocked');
  });
  it('stores only metadata for an uploaded executable HTML file', async () => {
    const state = createSeed();
    const payload = '<script>globalThis.__arhivExecuted = true</script>';
    const file = await inspectFile(new File([payload], 'project.html', { type: 'text/html' }));
    const workId = createWork(state, {
      title: 'HTML example',
      type: 'site',
      description: '',
      authors: ['student-1'],
      groupId: 'group-1',
      assignmentId: 'history-project',
      team: false,
      file,
    });
    const work = state.works.find((item) => item.id === workId)!;
    expect(Object.keys(file).sort()).toEqual(['digest', 'name', 'size', 'type']);
    expect(file.digest).toMatch(/^[a-f0-9]{64}$/);
    expect(work.content).toBe('');
    expect(work.trustedDemo).toBe(false);
    expect(JSON.stringify(work)).not.toContain(payload);
    expect(work.status).toBe('checking');
  });
});
