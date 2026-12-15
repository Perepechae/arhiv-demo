import { describe, expect, it } from 'vitest';
import { createSeed } from '../../src/data/seed';
import { getStatisticsRows, safeCsvCell } from '../../src/features/Organization';

describe('statistics attribution', () => {
  it('creates exactly one row for each author of a non-deleted work', () => {
    const state = createSeed();
    const rows = getStatisticsRows(state);
    expect(rows.filter((row) => row.work.id === 'history').map((row) => row.authorId)).toEqual([
      'student-1',
      'student-2',
    ]);
    expect(rows.some((row) => row.work.id === 'deleted')).toBe(false);
    expect(rows).toHaveLength(
      state.works
        .filter((work) => !work.deletedAt)
        .reduce((sum, work) => sum + new Set(work.authors).size, 0),
    );
  });

  it('keeps individual participant notes separate from the shared work comment and author group', () => {
    const state = createSeed();
    state.students[1].groupId = 'group-2';
    state.works[0].comment = 'Общий комментарий команды';
    state.works[0].participantComments = {
      'student-1': 'Проверить вклад первого участника',
      'student-2': 'Источники второго участника приняты',
    };
    const rows = getStatisticsRows(state).filter((row) => row.work.id === 'history');
    expect(rows.map((row) => row.groupName)).toEqual(['ИС-101', 'ИС-102']);
    expect(rows.map((row) => row.comment)).toEqual([
      'Проверить вклад первого участника',
      'Источники второго участника приняты',
    ]);
    expect(rows.map((row) => row.work.comment)).toEqual([
      'Общий комментарий команды',
      'Общий комментарий команды',
    ]);
    expect(rows.map((row) => row.assignmentName)).toEqual(['Проект по истории', 'Проект по истории']);
    expect(rows[0].version).toBe(2);
  });

  it('reports the pending latest version without changing the approved active version', () => {
    const state = createSeed();
    const work = state.works[0];
    work.versions.push({
      ...work.versions[0],
      id: 'history-v3',
      number: 3,
      date: '2026-12-15T10:00:00Z',
      status: 'pending',
    });
    const row = getStatisticsRows(state).find((item) => item.work.id === 'history')!;
    expect(row.version).toBe(3);
    expect(row.status).toBe('pending');
    expect(work.activeVersion).toBe('history-v2');
  });
});

describe('spreadsheet-safe CSV fields', () => {
  it.each([
    '=1+1',
    '+SUM(A1:A2)',
    '-1+2',
    '@SUM(A1:A2)',
    '  =HYPERLINK("https://example.com")',
    '\t=1+1',
    '\r\n=1+1',
    '\uFEFF=1+1',
    '\0=1+1',
  ])('neutralizes a formula prefix in %j', (value) => {
    expect(safeCsvCell(value)).toMatch(/^"'/);
  });

  it('quotes separators, embedded quotes and multiline text without losing text', () => {
    expect(safeCsvCell('Комментарий; "проверено"\nВторая строка')).toBe(
      '"Комментарий; ""проверено""\nВторая строка"',
    );
    expect(safeCsvCell('Ученик 01')).toBe('"Ученик 01"');
    expect(safeCsvCell(3)).toBe('"3"');
  });
});
