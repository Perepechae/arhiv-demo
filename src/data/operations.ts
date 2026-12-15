import { stateSchema, type DemoState, type FileMeta, type Work, type WorkType } from './schema';
import { createSeed } from './seed';
export const STORAGE_KEY = 'arhiv-demo:v1';
export const id = (prefix = 'item') => `${prefix}-${crypto.randomUUID()}`;
export function parseState(raw: string | null): { state: DemoState; recovered: boolean } {
  if (!raw) return { state: createSeed(), recovered: false };
  try {
    const saved = JSON.parse(raw);
    // Additive migration of the published v1 payload. Never replace valid user arrays.
    if (saved?.schemaVersion === 1 && saved.settings && typeof saved.settings === 'object') {
      saved.settings.notifyResources ??= saved.settings.notifySystem;
      saved.settings.notifyRecovery ??= saved.settings.notifySystem;
      saved.settings.gigaChat ??=
        Array.isArray(saved.events) &&
        saved.events.some((event: { title?: string }) => event?.title === 'Подключение GigaChat · демо');
    }
    return { state: stateSchema.parse(saved), recovered: false };
  } catch {
    return { state: createSeed(), recovered: true };
  }
}
export function logEvent(
  s: DemoState,
  title: string,
  detail = '',
  level: 'info' | 'warning' | 'error' = 'info',
  workId = '',
) {
  s.events.unshift({
    id: id('event'),
    title,
    detail,
    level,
    date: new Date().toISOString(),
    service: 'Демонстрация',
    workId,
  });
  s.events = s.events.slice(0, 200);
}
export function approveWorks(s: DemoState, ids: string[]) {
  let count = 0;
  for (const w of s.works.filter((w) => ids.includes(w.id) && !w.deletedAt)) {
    if (w.status === 'blocked') continue;
    const latest = w.versions.at(-1)!;
    if (latest.status !== 'pending') continue;
    latest.status = 'ready';
    w.status = 'ready';
    w.activeVersion = latest.id;
    w.updatedAt = new Date().toISOString();
    count++;
  }
  if (!count) throw new Error('В выбранных работах нет версий, готовых к одобрению.');
  logEvent(
    s,
    `Одобрено работ: ${count}`,
    'Демонстрационное решение владельца. Реальная проверка не выполнялась.',
  );
  return count;
}
export function trashWorks(s: DemoState, ids: string[]) {
  const now = new Date().toISOString();
  for (const w of s.works) if (ids.includes(w.id)) w.deletedAt = now;
  for (const r of s.runtime)
    if (ids.includes(r.workId) && r.status === 'running') {
      r.status = 'stopped';
      r.endedAt = Date.now();
      r.note = 'Работа перемещена в корзину';
    }
  logEvent(s, `Перемещено в корзину: ${ids.length}`);
}
export function restoreWorks(s: DemoState, ids: string[]) {
  for (const w of s.works) if (ids.includes(w.id)) w.deletedAt = null;
  s.pendingDeletes = s.pendingDeletes
    .map((p) => ({ ...p, workIds: p.workIds.filter((x) => !ids.includes(x)) }))
    .filter((p) => p.workIds.length > 0);
}
export function finalizeDeletes(s: DemoState, now: number) {
  const expired = s.pendingDeletes.filter((p) => p.expiresAt <= now);
  const ids = expired.flatMap((p) => p.workIds);
  s.works = s.works.filter((w) => !ids.includes(w.id) || !w.deletedAt);
  s.pendingDeletes = s.pendingDeletes.filter((p) => p.expiresAt > now);
  s.runtime = s.runtime.filter((r) => !ids.includes(r.workId));
  return ids.length;
}
export function safeUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}
export function classifyFile(name: string): WorkType {
  const ext = name.split('.').pop()?.toLowerCase();
  if (['html', 'htm', 'js', 'mjs', 'cjs', 'svg', 'exe', 'bat', 'cmd', 'sh', 'py'].includes(ext || ''))
    return 'other';
  if (ext === 'zip' || ext === 'rar' || ext === '7z') return 'archive';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'doc' || ext === 'docx' || ext === 'odt' || ext === 'txt') return 'document';
  if (ext === 'ppt' || ext === 'pptx' || ext === 'odp') return 'presentation';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext || '')) return 'image';
  return 'other';
}
export async function inspectFile(file: File): Promise<FileMeta> {
  if (file.size > 20 * 1024 * 1024)
    throw new Error(
      'Для этой локальной демонстрации выберите тестовый файл до 20 МБ. Сам файл не сохраняется.',
    );
  const buffer = await file.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', buffer);
  return {
    name: file.name.slice(0, 240),
    size: file.size,
    type: file.type,
    digest: Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join(''),
  };
}
export function addVersion(s: DemoState, workId: string, studentId: string, file: FileMeta, note: string) {
  const w = s.works.find((w) => w.id === workId && !w.deletedAt);
  const student = s.students.find((p) => p.id === studentId);
  if (!w || !student || student.revoked || !w.authors.includes(studentId))
    throw new Error('Доступ к работе больше не действует.');
  const assignment = s.assignments.find((a) => a.id === w.assignmentId);
  if (!w.updatesAllowed || !assignment?.updatesAllowed || assignment.status !== 'active')
    throw new Error('Обновления этой работы закрыты.');
  if (w.team && w.updatePolicy === 'creator' && w.authors[0] !== studentId)
    throw new Error('Обновлять эту работу может только создатель команды.');
  if (file.digest && w.versions.some((v) => v.file?.digest === file.digest))
    throw new Error('Этот файл уже был отправлен. Новая версия не нужна.');
  const now = new Date().toISOString();
  w.versions.push({
    id: id('version'),
    number: Math.max(...w.versions.map((v) => v.number)) + 1,
    date: now,
    authorId: studentId,
    note: note.trim(),
    file,
    status: 'checking',
  });
  w.updatedAt = now;
  logEvent(s, 'Получена новая версия', w.title, 'info', w.id);
  notifyEvent(s, 'notifyNew', 'Получена новая версия', `${w.title} · демонстрационная проверка ожидается.`);
}
export function createWork(
  s: DemoState,
  input: Pick<Work, 'title' | 'type' | 'description' | 'authors' | 'groupId' | 'assignmentId' | 'team'> & {
    file?: FileMeta;
    catalogId?: string;
    content?: string;
    url?: string;
    owner?: boolean;
    draft?: boolean;
    workId?: string;
  },
): string {
  if (s.settings.lowStorage)
    throw new Error('Недостаточно места — демонстрационный сценарий. Выключите его в хранилище.');
  if (!input.title.trim()) throw new Error('Введите название работы.');
  if (s.works.length >= 600)
    throw new Error('В демонстрации можно сохранить до 600 работ. Существующие записи сохранены.');
  const workId = input.workId || id('work');
  if (s.works.some((work) => work.id === workId)) throw new Error('Эта работа уже добавлена.');
  const versionId = id('version');
  const now = new Date().toISOString();
  const status = input.draft ? 'draft' : input.owner ? 'pending' : 'checking';
  const last = Math.max(1041, ...s.works.map((w) => Number(w.number.replace('ARH-', '')) || 1041));
  const assignment = s.assignments.find((a) => a.id === input.assignmentId);
  s.works.unshift({
    id: workId,
    number: `ARH-${String(last + 1).padStart(6, '0')}`,
    title: input.title.trim().slice(0, 160),
    type: input.type,
    cover: 'generic',
    authors: input.authors,
    groupId: input.groupId,
    catalogId: input.catalogId || '',
    assignmentId: input.assignmentId,
    description: input.description,
    content: input.content || '',
    comment: '',
    participantComments: {},
    status,
    createdAt: now,
    updatedAt: now,
    favorite: false,
    versions: [
      {
        id: versionId,
        number: 1,
        date: now,
        authorId: input.authors[0] || 'student-1',
        note: 'Первая версия',
        status,
        file: input.file,
      },
    ],
    activeVersion: versionId,
    updatesAllowed: assignment?.updatesAllowed ?? true,
    team: input.team,
    joinAllowed: assignment?.joinAllowed ?? true,
    updatePolicy: assignment?.updatePolicy || 'all',
    deletedAt: null,
    trustedDemo: false,
    url: input.url || '',
  });
  logEvent(s, 'Добавлена работа', input.title, 'info', workId);
  if (!input.owner && !input.draft) notifyEvent(s, 'notifyNew', 'Получена новая работа', input.title);
  return workId;
}
export function formatDate(value: string | number, full = false) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: full ? 'long' : 'short',
    year: 'numeric',
    ...(full ? {} : {}),
  }).format(new Date(value));
}
export function formatDateTime(value: string | number) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Moscow',
  }).format(new Date(value));
}
export function notifyEvent(
  s: DemoState,
  category: 'notifyNew' | 'notifySecurity' | 'notifySystem' | 'notifyResources' | 'notifyRecovery',
  title: string,
  detail: string,
  level: 'info' | 'warning' | 'error' = 'info',
) {
  if (!s.settings[category]) return;
  s.notifications.unshift({
    id: id('notification'),
    title,
    detail,
    level,
    date: new Date().toISOString(),
    read: false,
  });
  s.notifications = s.notifications.slice(0, 500);
}
export function formatBytes(n: number) {
  return n < 1024 ? `${n} Б` : n < 1048576 ? `${(n / 1024).toFixed(1)} КБ` : `${(n / 1048576).toFixed(1)} МБ`;
}
export function downloadText(name: string, content: string, type = 'text/plain;charset=utf-8') {
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
