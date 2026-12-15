import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { clearStudentSession, readStudentSession, writeStudentSession } from '../../src/data/student-session';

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
  it('does not bypass a work quarantine when a newer version is marked pending', () => {
    const state = createSeed();
    const work = state.works.find((item) => item.id === 'unsafe')!;
    work.versions.at(-1)!.status = 'pending';
    expect(() => approveWorks(state, ['unsafe'])).toThrow('нет версий');
    expect(work.status).toBe('blocked');
    expect(work.activeVersion).toBe('unsafe-v1');
  });
  it('new team work inherits closed update and invitation permissions', () => {
    const state = createSeed();
    const assignment = state.assignments[0];
    assignment.joinAllowed = false;
    assignment.updatesAllowed = false;
    assignment.updatePolicy = 'creator';
    const workId = createWork(state, {
      title: 'Closed team',
      type: 'site',
      description: '',
      authors: ['student-1'],
      groupId: 'group-1',
      assignmentId: assignment.id,
      team: true,
      file: changedFile,
    });
    const work = state.works.find((item) => item.id === workId)!;
    expect(work.joinAllowed).toBe(false);
    expect(work.updatesAllowed).toBe(false);
    expect(work.updatePolicy).toBe('creator');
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

describe('Student session lifecycle', () => {
  let storage: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
  };
  const previous = {
    assignmentId: 'history-project',
    studentId: 'student-1',
    login: 'demo-1',
    code: 'DEMO-2026',
  };
  const current = { ...previous, studentId: 'student-new', login: 'demo-new', code: 'DEMO-NEW' };
  beforeEach(() => {
    const values = new Map<string, string>();
    storage = {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        values.set(key, value);
      },
      removeItem: (key) => {
        values.delete(key);
      },
    };
    vi.stubGlobal('sessionStorage', storage);
    clearStudentSession();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    clearStudentSession();
    vi.unstubAllGlobals();
  });
  it('does not resurrect a previous student after denied writes or a denied logout', () => {
    storage.setItem('arhiv-demo:student', JSON.stringify(previous));
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new Error('Storage denied');
    });
    expect(writeStudentSession(current)).toBe(false);
    expect(readStudentSession('history-project')).toEqual(current);
    expect(readStudentSession('another-assignment')).toBeNull();
    vi.spyOn(storage, 'removeItem').mockImplementation(() => {
      throw new Error('Storage denied');
    });
    clearStudentSession();
    expect(readStudentSession('history-project')).toBeNull();
    expect(JSON.parse(storage.getItem('arhiv-demo:student')!)).toEqual(previous);
  });
  it('honors removal of a persisted student session and leaves the owner session intact', () => {
    storage.setItem('arhiv-demo:owner', 'owner-marker');
    expect(writeStudentSession(current)).toBe(true);
    expect(readStudentSession('history-project')).toEqual(current);
    storage.removeItem('arhiv-demo:student');
    expect(readStudentSession('history-project')).toBeNull();
    writeStudentSession(current);
    clearStudentSession();
    expect(readStudentSession('history-project')).toBeNull();
    expect(storage.getItem('arhiv-demo:owner')).toBe('owner-marker');
  });
});
