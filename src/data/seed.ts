import type { DemoState, Work } from './schema';

const definitions: Array<[string, string, Work['type'], Work['cover'], Work['status']]> = [
  ['history', 'Интерактивная карта', 'site', 'history', 'ready'],
  ['peter', 'Реформы Петра I', 'article', 'article', 'ready'],
  ['quiz', 'Исторический квиз', 'site', 'quiz', 'ready'],
  ['time', 'Смутное время', 'presentation', 'slides', 'ready'],
  ['city', 'Город и время', 'image', 'design', 'ready'],
  ['algebra', 'Линейная алгебра', 'document', 'algebra', 'ready'],
  ['webapp', 'Учебный сайт', 'application', 'history', 'ready'],
  ['game', 'Лабиринт', 'game', 'generic', 'ready'],
  ['pdf', 'Источники по истории', 'pdf', 'article', 'ready'],
  ['archive', 'Материалы проекта', 'archive', 'generic', 'ready'],
  ['link', 'Каталог музейных коллекций', 'link', 'generic', 'ready'],
  ['other', 'Чертёж учебного макета', 'other', 'generic', 'ready'],
  ['incoming-map', 'Карта торговых путей', 'site', 'history', 'pending'],
  ['incoming-pdf', 'Исследование города', 'pdf', 'article', 'checking'],
  ['unsafe', 'Архив с предупреждением', 'archive', 'generic', 'blocked'],
  ['deleted', 'Черновик проекта', 'document', 'algebra', 'ready'],
];

export function createSeed(): DemoState {
  const works: Work[] = definitions.map(([id, title, type, cover, status], i) => ({
    id,
    number: `ARH-${String(1042 + i).padStart(6, '0')}`,
    title,
    type,
    cover,
    status,
    authors: i === 0 ? ['student-1', 'student-2'] : [`student-${(i % 6) + 1}`],
    groupId: i % 3 === 2 ? 'group-2' : 'group-1',
    catalogId: '',
    assignmentId: 'history-project',
    description:
      id === 'history'
        ? 'Учебный проект о ключевых событиях российской истории. Интерактивная карта, временная шкала и источники.'
        : id === 'peter'
          ? 'Исследование преобразований начала XVIII века.'
          : 'Демонстрационная учебная работа. Все материалы и сведения созданы для портфолио.',
    content:
      id === 'peter'
        ? 'Реформы Петра I\n\nВ начале XVIII века в России менялись государственное управление, образование и повседневная жизнь.\n\nОбразование\nОткрывались школы навигации, инженерного дела и других прикладных наук.\n\nГосударство\nПоявились Сенат и коллегии, а Табель о рангах установила порядок государственной службы.\n\nИтоги\nПреобразования затронули многие стороны жизни общества. Этот текст — краткий демонстрационный материал.'
        : '',
    comment: id === 'history' ? 'Проверить список источников перед демонстрацией.' : '',
    participantComments: {},
    createdAt: '2026-12-06T09:00:00.000Z',
    updatedAt: '2026-12-08T11:32:00.000Z',
    favorite: id === 'history' || id === 'city',
    versions: [
      {
        id: `${id}-v1`,
        number: 1,
        date: '2026-12-06T09:00:00.000Z',
        authorId: `student-${(i % 6) + 1}`,
        note: 'Первая версия',
        status,
        file: {
          name: `${id}.${type === 'site' || type === 'application' || type === 'archive' ? 'zip' : type === 'document' ? 'docx' : type === 'presentation' ? 'pptx' : type === 'pdf' ? 'pdf' : 'txt'}`,
          type: 'application/octet-stream',
          size: Math.round((1.2 + i * 0.4) * 1024 * 1024),
        },
      },
    ],
    activeVersion: `${id}-v1`,
    updatesAllowed: true,
    team: i === 0,
    joinAllowed: true,
    updatePolicy: 'all',
    deletedAt: id === 'deleted' ? '2026-12-10T12:00:00.000Z' : null,
    trustedDemo: true,
    url: type === 'link' ? 'https://example.com/collections' : '',
  }));
  works[0].versions.push({
    ...works[0].versions[0],
    id: 'history-v2',
    number: 2,
    date: '2026-12-08T11:32:00.000Z',
    note: 'Добавлены события и список источников',
    file: { name: 'history-project.zip', size: 5033164, type: 'application/zip' },
  });
  works[0].activeVersion = 'history-v2';
  return {
    schemaVersion: 1,
    revision: 0,
    navigation: { expandedCatalogIds: [] },
    works,
    catalogs: [],
    groups: [
      { id: 'group-1', name: 'ИС-101', description: 'Демонстрационная группа · информационные системы' },
      { id: 'group-2', name: 'ИС-102', description: 'Демонстрационная группа · веб-разработка' },
      { id: 'group-3', name: 'ИС-103', description: 'Демонстрационная группа · дизайн' },
    ],
    students: Array.from({ length: 6 }, (_, i) => ({
      id: `student-${i + 1}`,
      name: `Ученик ${String(i + 1).padStart(2, '0')}`,
      groupId: i % 3 === 2 ? 'group-2' : 'group-1',
      login: `demo-${i + 1}`,
      code: 'DEMO-2026',
      revoked: false,
    })),
    assignments: [
      {
        id: 'history-project',
        title: 'Проект по истории',
        description:
          'Подготовьте учебный проект. Это демонстрационная форма — используйте вымышленное имя и тестовый файл.',
        catalogId: '',
        mode: 'both',
        newAllowed: true,
        updatesAllowed: true,
        joinAllowed: true,
        updatePolicy: 'all',
        status: 'active',
        createdAt: '2026-12-01T10:00:00.000Z',
      },
      {
        id: 'design-project',
        title: 'Архитектура города',
        description: 'Соберите материал о городской среде.',
        catalogId: '',
        mode: 'individual',
        newAllowed: true,
        updatesAllowed: true,
        joinAllowed: false,
        updatePolicy: 'creator',
        status: 'disabled',
        createdAt: '2026-12-03T10:00:00.000Z',
      },
    ],
    events: [
      {
        id: 'event-1',
        title: 'Демонстрационные данные готовы',
        detail: 'Все действия выполняются только в вашем браузере. Внешние службы не подключены.',
        date: '2026-12-15T09:00:00.000Z',
        level: 'info',
        service: 'Демонстрация',
        workId: '',
      },
      {
        id: 'event-2',
        title: 'Проверка завершена',
        detail: 'Пример отчёта. Реальное сканирование не выполнялось.',
        date: '2026-12-10T11:32:00.000Z',
        level: 'info',
        service: 'Проверка · демо',
        workId: 'incoming-map',
      },
      {
        id: 'event-3',
        title: 'Обнаружен подозрительный файл',
        detail: 'Подготовленный учебный сценарий карантина. Файл не загружался и не запускался.',
        date: '2026-12-10T11:00:00.000Z',
        level: 'warning',
        service: 'Безопасность · демо',
        workId: 'unsafe',
      },
    ],
    notifications: [
      {
        id: 'notice-1',
        title: 'Новая работа ожидает одобрения',
        detail: 'Карта торговых путей · ИС-101',
        date: '2026-12-15T08:30:00.000Z',
        read: false,
        level: 'info',
      },
      {
        id: 'notice-2',
        title: 'Работа в карантине',
        detail: 'Демонстрация предупреждения о подозрительном архиве.',
        date: '2026-12-14T10:00:00.000Z',
        read: false,
        level: 'warning',
      },
    ],
    runtime: [
      {
        id: 'run-history',
        workId: 'webapp',
        startedAt: 1796986800000,
        lastActivityAt: 1796987400000,
        endedAt: 1796987520000,
        status: 'stopped',
        environment: 'python',
        note: 'Демонстрация остановлена владельцем',
      },
    ],
    pendingDeletes: [],
    settings: {
      name: 'Владелец',
      twoFactor: false,
      telegram: false,
      notifyNew: true,
      notifySecurity: true,
      notifySystem: true,
      notifyResources: true,
      notifyRecovery: true,
      gigaChat: false,
      lowStorage: false,
      extraSession: true,
    },
  };
}
