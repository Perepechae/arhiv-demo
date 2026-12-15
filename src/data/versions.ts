import type { DemoState, Work } from './schema';
import { id, logEvent, trashWorks } from './operations';

export function duplicateWorks(state: DemoState, target: Work) {
  const digest = target.versions.find((version) => version.id === target.activeVersion)?.file?.digest;
  if (!digest || target.status !== 'ready') return [];
  const authors = [...target.authors].sort().join('\u0000');
  return state.works.filter(
    (work) =>
      work.id !== target.id &&
      !work.deletedAt &&
      work.status === 'ready' &&
      work.type === target.type &&
      work.groupId === target.groupId &&
      work.assignmentId === target.assignmentId &&
      [...work.authors].sort().join('\u0000') === authors &&
      work.versions.find((version) => version.id === work.activeVersion)?.file?.digest === digest,
  );
}

export function mergeDuplicateWorks(state: DemoState, targetId: string, sourceIds: string[]) {
  const target = state.works.find((work) => work.id === targetId && !work.deletedAt);
  if (!target) throw new Error('Основная работа больше недоступна.');
  const eligible = duplicateWorks(state, target);
  const sources = [...new Set(sourceIds)].map((sourceId) => eligible.find((work) => work.id === sourceId));
  if (!sources.length || sources.some((work) => !work))
    throw new Error('Выберите записи с одинаковым файлом, участниками, группой и заданием.');
  const duplicates = sources as Work[];
  if (target.versions.length + duplicates.reduce((sum, work) => sum + work.versions.length, 0) > 100)
    throw new Error('Объединение превысит 100 версий. Исходные записи сохранены без изменений.');
  const original = structuredClone(target);
  const originalSources = structuredClone(duplicates);
  const comment = [
    target.comment,
    ...duplicates
      .filter((work) => work.comment && work.comment !== target.comment)
      .map((work) => `${work.number}: ${work.comment}`),
  ]
    .filter(Boolean)
    .join('\n\n');
  if (
    comment.length > 8000 ||
    duplicates.some((work) => work.versions.some((version) => version.note.length > 7900))
  )
    throw new Error('Слишком много текста для объединения. Исходные записи сохранены без изменений.');
  const participantComments = { ...target.participantComments };
  for (const work of duplicates)
    for (const [studentId, note] of Object.entries(work.participantComments)) {
      if (!note || participantComments[studentId] === note) continue;
      participantComments[studentId] = [participantComments[studentId], `${work.number}: ${note}`]
        .filter(Boolean)
        .join('\n\n');
      if (participantComments[studentId].length > 8000)
        throw new Error('Личная заметка превышает лимит. Исходные записи сохранены без изменений.');
    }
  let number = Math.max(...target.versions.map((version) => version.number));
  for (const work of duplicates)
    for (const version of work.versions)
      target.versions.push({
        ...structuredClone(version),
        id: id('version'),
        number: ++number,
        note: `Из ${work.number}, версия ${version.number}. ${version.note}`,
      });
  target.comment = comment;
  target.participantComments = participantComments;
  trashWorks(
    state,
    duplicates.map((work) => work.id),
  );
  logEvent(
    state,
    'Дубли объединены',
    `${target.number}: ${duplicates.map((work) => work.number).join(', ')}. Основная версия сохранена.`,
    'info',
    target.id,
  );
  return {
    original,
    originalSources,
    finished: structuredClone(target),
    finishedSources: structuredClone(duplicates),
  };
}

export function undoMerge(state: DemoState, snapshot: ReturnType<typeof mergeDuplicateWorks>) {
  const target = state.works.find((work) => work.id === snapshot.original.id);
  if (
    JSON.stringify(target) !== JSON.stringify(snapshot.finished) ||
    snapshot.finishedSources.some(
      (saved) => JSON.stringify(state.works.find((work) => work.id === saved.id)) !== JSON.stringify(saved),
    )
  )
    throw new Error(
      'После объединения записи изменились. Для сохранности новых изменений используйте восстановление из корзины.',
    );
  Object.assign(target!, structuredClone(snapshot.original));
  for (const source of snapshot.originalSources)
    Object.assign(
      state.works.find((work) => work.id === source.id)!,
      structuredClone(source),
    );
  logEvent(state, 'Объединение дублей отменено');
}
