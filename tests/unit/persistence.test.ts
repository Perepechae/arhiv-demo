import { describe, expect, it } from 'vitest';
import { createSeed } from '../../src/data/seed';
import {
  classifyFile,
  createWork,
  finalizeDeletes,
  inspectFile,
  parseState,
  safeUrl,
  trashWorks,
} from '../../src/data/operations';

describe('Local persistence boundaries', () => {
  it('restores valid data and preserves independent copies of seed state', () => {
    const state = createSeed();
    state.settings.name = 'Тестовый владелец';
    const parsed = parseState(JSON.stringify(state));
    expect(parsed.recovered).toBe(false);
    expect(parsed.state.settings.name).toBe('Тестовый владелец');
    expect(createSeed().settings.name).not.toBe('Тестовый владелец');
  });

  it.each(['{broken', '{}', 'null', '[]', '{"schemaVersion":2}', '"string"'])(
    'recovers from invalid storage: %s',
    (raw) => {
      expect(parseState(raw).recovered).toBe(true);
      expect(parseState(raw).state.works.length).toBeGreaterThan(10);
    },
  );

  it('rejects invalid dates before they can crash an Intl formatter', () => {
    const state = createSeed();
    state.works[0].createdAt = 'not-a-date';
    expect(parseState(JSON.stringify(state)).recovered).toBe(true);
  });

  it('strips unknown persisted fields so byte content is not retained', () => {
    const state = createSeed();
    const raw = JSON.stringify({ ...state, arbitraryCode: '<script>run()</script>' });
    expect(JSON.stringify(parseState(raw).state)).not.toContain('arbitraryCode');
  });

  it('preserves legacy runtime history without inventing a version and round-trips new snapshots', () => {
    const state = createSeed();
    state.settings.name = 'Сохранённый владелец';
    const legacy = structuredClone(state.runtime[0]);
    delete legacy.versionId;
    delete legacy.versionNumber;
    state.runtime = [legacy, { ...legacy, id: 'snapshot-run', versionId: 'webapp-v1', versionNumber: 1 }];
    const parsed = parseState(JSON.stringify(state));
    expect(parsed.recovered).toBe(false);
    expect(parsed.state.settings.name).toBe('Сохранённый владелец');
    expect(parsed.state.runtime[0]).toEqual(legacy);
    expect(parsed.state.runtime[0]).not.toHaveProperty('versionId');
    expect(parsed.state.runtime[0]).not.toHaveProperty('versionNumber');
    expect(parsed.state.runtime[1]).toMatchObject({ versionId: 'webapp-v1', versionNumber: 1 });
    expect(parsed.state.works).toEqual(state.works);
  });

  it('stops active demonstrations when their work enters the trash', () => {
    const state = createSeed();
    state.runtime.push({
      id: 'test-run',
      workId: 'webapp',
      startedAt: Date.now(),
      lastActivityAt: Date.now(),
      endedAt: null,
      status: 'running',
      environment: 'node',
      note: '',
    });
    trashWorks(state, ['webapp']);
    expect(state.runtime.find((run) => run.id === 'test-run')?.status).toBe('stopped');
    expect(state.runtime.find((run) => run.id === 'test-run')?.endedAt).not.toBeNull();
  });

  it('never removes a restored work when a stale deletion deadline expires', () => {
    const state = createSeed();
    state.pendingDeletes.push({ id: 'stale-batch', workIds: ['history', 'deleted'], expiresAt: 10 });
    finalizeDeletes(state, 11);
    expect(state.works.some((work) => work.id === 'history')).toBe(true);
    expect(state.works.some((work) => work.id === 'deleted')).toBe(false);
  });

  it('rejects low-storage scenarios before any partial work is added', () => {
    const state = createSeed();
    state.settings.lowStorage = true;
    const before = state.works.length;
    expect(() =>
      createWork(state, {
        title: 'Test',
        type: 'document',
        description: '',
        authors: ['student-1'],
        groupId: 'group-1',
        assignmentId: 'history-project',
        team: false,
      }),
    ).toThrow('Недостаточно места');
    expect(state.works).toHaveLength(before);
  });
});

describe('Untrusted input', () => {
  it.each([
    'javascript:alert(1)',
    'data:text/html,test',
    'file:///etc/passwd',
    '//example.com',
    'https://user:password@example.com',
    'http://user@example.com',
    'not a link',
  ])('rejects active, credentialed, or malformed URL %s', (value) => expect(safeUrl(value)).toBeNull());
  it('normalizes permitted URLs without fetching them', () => {
    expect(safeUrl('https://example.com/project')).toBe('https://example.com/project');
  });
  it.each(['unsafe.html', 'unsafe.JS', 'vector.svg', 'server.py', 'run.sh', 'launch.exe'])(
    'classifies executable file %s as inert metadata',
    (name) => expect(classifyFile(name)).toBe('other'),
  );
  it('limits hashing memory before reading a large upload', async () => {
    const file = new File([new Uint8Array(20 * 1024 * 1024 + 1)], 'big.bin');
    await expect(inspectFile(file)).rejects.toThrow('20 МБ');
  });
});
