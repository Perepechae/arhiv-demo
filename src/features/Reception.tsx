import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  Copy,
  MoreHorizontal,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Button,
  Confirm,
  Dropdown,
  EmptyState,
  Field,
  Modal,
  Notice,
  PageHeader,
  SearchField,
  Status,
  Table,
} from '../components/ui';
import { copyText, localLink } from '../data/clipboard';
import { catalogOptions } from '../data/catalogs';
import {
  approveWorks,
  downloadText,
  formatBytes,
  formatDate,
  id as makeId,
  logEvent,
  notifyEvent,
  restoreWorks,
  trashWorks,
} from '../data/operations';
import {
  type Assignment,
  type DemoState,
  type Work,
  type WorkStatus,
  statusLabels,
  typeLabels,
} from '../data/schema';
import { useStore } from '../data/store';
import './reception.css';

const assignmentStatus = { active: 'Активна', disabled: 'Отключена', revoked: 'Отозвана' };
const latestStatus = (work: Work) => work.versions.at(-1)?.status || work.status;
const groupName = (state: DemoState, groupId: string) =>
  state.groups.find((group) => group.id === groupId)?.name || 'Без группы';
const names = (state: DemoState, work: Work) =>
  work.authors
    .map((author) => state.students.find((student) => student.id === author)?.name || 'Участник удалён')
    .join(', ');
const matches = (state: DemoState, work: Work, query: string) =>
  `${work.title} ${work.number} ${names(state, work)} ${groupName(state, work.groupId)}`
    .toLocaleLowerCase('ru')
    .includes(query.toLocaleLowerCase('ru').trim());

function ActionMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Dropdown label={label} trigger={<MoreHorizontal size={18} />}>
      {children}
    </Dropdown>
  );
}

function DemoCheckNotice() {
  return (
    <Notice title="Демонстрационный режим">
      Результаты подготовлены для показа интерфейса. GitHub Actions, ClamAV, Semgrep и GigaChat здесь не
      запускаются. Загруженные файлы не проверяются и не исполняются.
    </Notice>
  );
}

function simulateCheck(state: DemoState, workId: string) {
  const work = state.works.find((item) => item.id === workId && !item.deletedAt);
  if (!work) throw new Error('Работа больше не доступна.');
  const version = work.versions.at(-1)!;
  // A repeated demonstration must never remove an existing quarantine decision.
  const blocked = version.status === 'blocked' || work.status === 'blocked';
  // Repeating a demonstration is not a new moderation decision. In particular,
  // an already approved version must keep working while its example report is shown.
  if (blocked) version.status = 'blocked';
  else if (version.status !== 'ready') version.status = 'pending';
  if (!work.versions.some((item) => item.status === 'ready')) work.status = version.status;
  logEvent(
    state,
    blocked ? 'Повторён сценарий карантина' : 'Завершена демонстрация проверки',
    `${work.title}. Реальный анализ файлов не выполнялся.`,
    blocked ? 'warning' : 'info',
    work.id,
  );
  notifyEvent(
    state,
    'notifySecurity',
    blocked ? 'Сценарий проверки: карантин' : 'Демонстрация проверки завершена',
    work.title,
    blocked ? 'warning' : 'info',
  );
}

export function AssignmentsPage({ mode = 'assignments' }: { mode?: 'assignments' | 'links' }) {
  const { state, mutate, notify } = useStore();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const isLinks = mode === 'links';
  const base = isLinks ? '/links' : '/assignments';
  const rows = state.assignments.filter(
    (assignment) =>
      assignment.title.toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru').trim()) &&
      (filter === 'all' || assignment.status === filter),
  );
  const revoke = state.assignments.find((assignment) => assignment.id === revokeId);
  const deleting = state.assignments.find((assignment) => assignment.id === deleteId);
  const disabled = state.assignments.find(
    (assignment) => assignment.id === params.get('disabled') && assignment.status === 'disabled',
  );

  async function copy(assignment: Assignment) {
    const success = await copyText(localLink(`/submit/${assignment.id}`));
    notify(
      success
        ? 'Ссылка для сдачи скопирована.'
        : 'Браузер не разрешил копирование. Откройте ссылку и скопируйте адрес.',
    );
  }

  function toggle(assignment: Assignment) {
    const changed = mutate((draft) => {
      const current = draft.assignments.find((item) => item.id === assignment.id);
      if (!current || current.status === 'revoked')
        throw new Error('Отозванную ссылку нельзя включить снова. Создайте новую.');
      current.status = current.status === 'active' ? 'disabled' : 'active';
      logEvent(
        draft,
        current.status === 'active' ? 'Приём по ссылке включён' : 'Приём по ссылке отключён',
        current.title,
      );
    });
    if (changed) {
      setParams(assignment.status === 'active' ? { disabled: assignment.id } : {});
      notify(assignment.status === 'active' ? 'Приём по ссылке отключён.' : 'Приём по ссылке включён.');
    }
  }

  function assignmentActions(assignment: Assignment) {
    return (
      <div className="reception-row-actions">
        <Link className="text-link" to={`/submit/${assignment.id}`}>
          Открыть форму <ArrowUpRight size={14} />
        </Link>
        <Button
          variant="ghost"
          aria-label={`Скопировать ссылку: ${assignment.title}`}
          icon={<Copy size={16} />}
          onClick={() => void copy(assignment)}
        />
        <ActionMenu label={`Действия с заданием: ${assignment.title}`}>
          <Link to={`${base}/${assignment.id}/edit`}>Редактировать</Link>
          {assignment.status !== 'revoked' && (
            <>
              <button onClick={() => toggle(assignment)}>
                {assignment.status === 'active' ? 'Отключить приём' : 'Включить приём'}
              </button>
              <button className="reception-danger-text" onClick={() => setRevokeId(assignment.id)}>
                Отозвать ссылку
              </button>
            </>
          )}
          <button className="reception-danger-text" onClick={() => setDeleteId(assignment.id)}>
            Удалить задание
          </button>
        </ActionMenu>
      </div>
    );
  }

  return (
    <div className="page reception-page">
      {disabled ? (
        <>
          <PageHeader
            title="Ссылка отключена"
            back={{ to: base, label: isLinks ? 'Ссылки для сдачи' : 'Задания' }}
          />
          <Notice title="Приём временно остановлен">
            По ссылке «{disabled.title}» нельзя сдавать новые работы, отправлять обновления или присоединяться
            к командам. Уже принятые материалы сохранены.
          </Notice>
          <div className="actions">
            <Button variant="primary" onClick={() => toggle(disabled)}>
              Включить приём
            </Button>
            <Button variant="danger" onClick={() => setRevokeId(disabled.id)}>
              Отозвать ссылку
            </Button>
          </div>
        </>
      ) : (
        <>
          <PageHeader
            title={isLinks ? 'Ссылки для сдачи' : 'Задания'}
            description={
              isLinks
                ? 'Бессрочные ссылки для новых работ, обновлений и команд.'
                : 'Учебные задания и связанные с ними работы.'
            }
            actions={
              <Link className="button primary" to={`${base}/new`}>
                <Plus size={16} />
                {isLinks ? 'Создать ссылку' : 'Создать задание'}
              </Link>
            }
          />
          <div className="toolbar reception-toolbar">
            <SearchField
              value={query}
              onChange={setQuery}
              label="Поиск задания"
              placeholder="Поиск по названию…"
            />
            <select
              aria-label="Состояние ссылки"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="all">Все состояния</option>
              <option value="active">Активные</option>
              <option value="disabled">Отключённые</option>
              <option value="revoked">Отозванные</option>
            </select>
            <Button
              onClick={() => {
                setQuery('');
                setFilter('all');
              }}
            >
              Сбросить
            </Button>
          </div>
          {isLinks && (
            <Notice title="Ссылки без срока действия">
              Вы можете временно отключить приём или отозвать ссылку. Уже принятые работы сохраняются. В
              демоверсии изменения доступны только в этом браузере.
            </Notice>
          )}
          {rows.length ? (
            <>
              <div className="reception-desktop-list">
                <Table label={isLinks ? 'Ссылки для сдачи' : 'Учебные задания'}>
                  <thead>
                    <tr>
                      <th scope="col">{isLinks ? 'Ссылка / задание' : 'Задание'}</th>
                      <th scope="col">Формат</th>
                      <th scope="col">Работы</th>
                      <th scope="col">Состояние</th>
                      <th scope="col">Действия</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((assignment) => (
                      <tr key={assignment.id}>
                        <td>
                          <Link className="text-link reception-title" to={`${base}/${assignment.id}/edit`}>
                            {assignment.title}
                          </Link>
                          <small className="reception-row-note">
                            Создано {formatDate(assignment.createdAt)}
                          </small>
                        </td>
                        <td>
                          {assignment.mode === 'both'
                            ? 'Индивидуальные и групповые'
                            : assignment.mode === 'team'
                              ? 'Групповые'
                              : 'Индивидуальные'}
                        </td>
                        <td>
                          {
                            state.works.filter(
                              (work) => work.assignmentId === assignment.id && !work.deletedAt,
                            ).length
                          }
                        </td>
                        <td>
                          <span className={`reception-state ${assignment.status}`}>
                            {assignmentStatus[assignment.status]}
                          </span>
                        </td>
                        <td>{assignmentActions(assignment)}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
              <ul
                className="reception-mobile-list"
                aria-label={isLinks ? 'Ссылки для сдачи' : 'Учебные задания'}
              >
                {rows.map((assignment) => (
                  <li className="reception-mobile-card" key={assignment.id}>
                    <div className="reception-mobile-heading">
                      <h2>
                        <Link className="text-link" to={`${base}/${assignment.id}/edit`}>
                          {assignment.title}
                        </Link>
                      </h2>
                      <span className={`reception-state ${assignment.status}`}>
                        {assignmentStatus[assignment.status]}
                      </span>
                    </div>
                    <p>
                      {assignment.mode === 'both'
                        ? 'Индивидуальные и групповые'
                        : assignment.mode === 'team'
                          ? 'Групповые'
                          : 'Индивидуальные'}
                    </p>
                    <dl className="reception-mobile-meta">
                      <div>
                        <dt>Создано</dt>
                        <dd>{formatDate(assignment.createdAt)}</dd>
                      </div>
                      <div>
                        <dt>Работы</dt>
                        <dd>
                          {
                            state.works.filter(
                              (work) => work.assignmentId === assignment.id && !work.deletedAt,
                            ).length
                          }
                        </dd>
                      </div>
                    </dl>
                    {assignmentActions(assignment)}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <EmptyState
              title="Задания не найдены"
              description={
                query || filter !== 'all'
                  ? 'Измените поисковый запрос или сбросьте фильтры.'
                  : 'Создайте задание, чтобы показать сценарий сдачи работ.'
              }
              action={
                <Button
                  onClick={() => {
                    setQuery('');
                    setFilter('all');
                  }}
                >
                  Сбросить фильтры
                </Button>
              }
            />
          )}
        </>
      )}
      {revoke && (
        <Confirm
          title="Отозвать ссылку?"
          description={`Приём по ссылке «${revoke.title}» закроется. Новые работы, обновления и присоединение станут недоступны. Принятые работы останутся в библиотеке.`}
          confirm="Отозвать ссылку"
          danger
          onClose={() => setRevokeId(null)}
          onConfirm={() => {
            if (
              mutate((draft) => {
                const current = draft.assignments.find((item) => item.id === revoke.id);
                if (!current) throw new Error('Задание не найдено.');
                current.status = 'revoked';
                logEvent(draft, 'Ссылка отозвана', current.title, 'warning');
              })
            ) {
              setRevokeId(null);
              setParams({});
              notify('Ссылка отозвана. Работы сохранены.');
            }
          }}
        />
      )}
      {deleting && (
        <Confirm
          title="Удалить задание?"
          description={`Задание «${deleting.title}» и его ссылка исчезнут из списка. Все работы и версии останутся в библиотеке без привязки к этому заданию. Удаление можно отменить в течение 10 секунд.`}
          confirm="Удалить задание"
          danger
          onClose={() => setDeleteId(null)}
          onConfirm={() => {
            const saved = structuredClone(deleting);
            const linkedWorkIds = state.works
              .filter((work) => work.assignmentId === deleting.id)
              .map((work) => work.id);
            if (
              mutate((draft) => {
                draft.assignments = draft.assignments.filter((item) => item.id !== saved.id);
                for (const work of draft.works) if (work.assignmentId === saved.id) work.assignmentId = '';
                logEvent(draft, 'Задание удалено', `${saved.title}. Работы и версии сохранены.`, 'warning');
              })
            ) {
              setDeleteId(null);
              notify(
                'Задание удалено. Работы сохранены.',
                () => {
                  if (
                    mutate((draft) => {
                      if (!draft.assignments.some((item) => item.id === saved.id))
                        draft.assignments.push(saved);
                      for (const work of draft.works)
                        if (linkedWorkIds.includes(work.id) && !work.assignmentId)
                          work.assignmentId = saved.id;
                      logEvent(draft, 'Удаление задания отменено', saved.title);
                    })
                  )
                    notify('Задание восстановлено.');
                },
                10000,
              );
            }
          }}
        />
      )}
    </div>
  );
}

function assignmentDefaults(existing?: Assignment) {
  return existing
    ? { ...existing }
    : {
        id: '',
        title: '',
        description: '',
        catalogId: '',
        mode: 'both' as const,
        newAllowed: true,
        updatesAllowed: true,
        joinAllowed: true,
        updatePolicy: 'all' as const,
        status: 'active' as const,
        createdAt: '',
      };
}

export function AssignmentEditor() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { state, mutate, notify } = useStore();
  const existing = state.assignments.find((item) => item.id === id);
  const [form, setForm] = useState<Assignment>(() => assignmentDefaults(existing));
  const [error, setError] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const [createdId, setCreatedId] = useState<string | null>(null);
  const base = location.pathname.startsWith('/links') ? '/links' : '/assignments';
  const isLink = base === '/links';
  const editing = Boolean(id);

  useEffect(() => {
    setForm(assignmentDefaults(existing));
    setCreatedId(null);
    setError('');
    setCatalogError('');
    // Changes inside the open form should not be overwritten by unrelated store writes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function set<K extends keyof Assignment>(key: K, value: Assignment[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setCatalogError('');
    if (!form.title.trim()) {
      setError('Введите название задания.');
      return;
    }
    if (form.catalogId && !state.catalogs.some((catalog) => catalog.id === form.catalogId)) {
      setCatalogError('Каталог больше не существует. Выберите другое расположение.');
      return;
    }
    if (editing && !existing) {
      setError('Задание больше не доступно.');
      return;
    }
    const assignedId = existing?.id || makeId('assignment');
    const success = mutate((draft) => {
      if (form.catalogId && !draft.catalogs.some((catalog) => catalog.id === form.catalogId))
        throw new Error('Каталог больше не существует. Выберите другое расположение.');
      const next: Assignment = {
        ...form,
        id: assignedId,
        title: form.title.trim(),
        description: form.description.trim(),
        joinAllowed: form.mode !== 'individual' && form.joinAllowed,
        createdAt: existing?.createdAt || new Date().toISOString(),
      };
      if (existing) {
        const index = draft.assignments.findIndex((item) => item.id === existing.id);
        if (index < 0) throw new Error('Задание больше не доступно.');
        next.status = draft.assignments[index].status;
        draft.assignments[index] = next;
      } else draft.assignments.unshift(next);
      logEvent(draft, existing ? 'Задание изменено' : 'Создано задание', next.title);
    });
    if (success) {
      if (editing) {
        notify('Изменения сохранены.');
        navigate(base);
      } else setCreatedId(assignedId);
    } else setError('Изменения не сохранены. Проверьте данные и повторите.');
  }

  if (editing && !existing)
    return (
      <div className="page">
        <PageHeader title="Задание не найдено" />
        <EmptyState
          title="Такого задания нет в демоданных"
          action={
            <Link className="button primary" to={base}>
              К заданиям
            </Link>
          }
        />
      </div>
    );
  if (createdId)
    return (
      <div className="page reception-page">
        <PageHeader
          title={isLink ? 'Ссылка создана' : 'Задание создано'}
          back={{ to: base, label: isLink ? 'Ссылки для сдачи' : 'Задания' }}
        />
        <section className="panel reception-success">
          <span className="reception-success-icon" aria-hidden="true">
            <Check size={24} />
          </span>
          <h2>{form.title}</h2>
          <p>Откройте форму ученика и попробуйте сдать тестовую работу.</p>
          <Field label="Адрес для сдачи">
            <input
              value={localLink(`/submit/${createdId}`)}
              readOnly
              onFocus={(event) => event.target.select()}
            />
          </Field>
          <div className="actions">
            <Button
              variant="primary"
              icon={<Copy size={15} />}
              onClick={async () =>
                notify(
                  (await copyText(localLink(`/submit/${createdId}`)))
                    ? 'Ссылка скопирована.'
                    : 'Скопируйте выделенный адрес вручную.',
                )
              }
            >
              Скопировать ссылку
            </Button>
            <Link className="button secondary" to={`/submit/${createdId}`}>
              Открыть форму ученика <ArrowUpRight size={15} />
            </Link>
          </div>
          <Notice title="Ссылка бессрочная">
            Демо: созданное задание хранится в LocalStorage этого браузера. На другом устройстве созданные
            здесь данные не появятся.
          </Notice>
          <Link className="text-link" to={base}>
            Вернуться к списку
          </Link>
        </section>
      </div>
    );

  return (
    <div className="page reception-page">
      <PageHeader
        title={
          editing
            ? isLink
              ? 'Редактировать ссылку'
              : 'Редактировать задание'
            : isLink
              ? 'Создать ссылку для сдачи'
              : 'Создать задание'
        }
        description="Укажите задание и выберите доступные ученикам действия."
        back={{ to: base, label: isLink ? 'Ссылки для сдачи' : 'Задания' }}
      />
      <form className="panel reception-editor" onSubmit={submit} noValidate>
        <div className="reception-editor-columns">
          <div className="reception-form-stack">
            <h2>О задании</h2>
            <Field label="Название задания *" error={error}>
              <input
                value={form.title}
                onChange={(event) => set('title', event.target.value)}
                maxLength={160}
                aria-invalid={Boolean(error)}
                autoComplete="off"
                placeholder="Например, проект по истории"
                required
              />
            </Field>
            <Field label="Описание">
              <textarea
                value={form.description}
                onChange={(event) => set('description', event.target.value)}
                maxLength={8000}
                rows={5}
                placeholder="Что нужно подготовить и приложить"
              />
            </Field>
            <Field label="Каталог для принятых работ" error={catalogError}>
              <select value={form.catalogId} onChange={(event) => set('catalogId', event.target.value)}>
                <option value="">Без каталога</option>
                {catalogOptions(state.catalogs).map(({ catalog, path }) => (
                  <option key={catalog.id} value={catalog.id}>
                    {path}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Тип сдачи">
              <select
                value={form.mode}
                onChange={(event) => set('mode', event.target.value as Assignment['mode'])}
              >
                <option value="both">Индивидуальная и групповая</option>
                <option value="individual">Только индивидуальная</option>
                <option value="team">Только групповая</option>
              </select>
            </Field>
            <Notice title="Без срока действия">
              Ссылку можно отключить и включить снова. Срок для неё задавать не нужно.
            </Notice>
          </div>
          <div className="reception-form-stack">
            <h2>Разрешённые действия</h2>
            <label className="reception-check">
              <input
                type="checkbox"
                checked={form.newAllowed}
                onChange={(event) => set('newAllowed', event.target.checked)}
              />
              <span>Сдавать новые работы</span>
            </label>
            <label className="reception-check">
              <input
                type="checkbox"
                checked={form.updatesAllowed}
                onChange={(event) => set('updatesAllowed', event.target.checked)}
              />
              <span>Обновлять существующие работы</span>
            </label>
            <label className="reception-check">
              <input
                type="checkbox"
                checked={form.mode !== 'individual' && form.joinAllowed}
                disabled={form.mode === 'individual'}
                onChange={(event) => set('joinAllowed', event.target.checked)}
              />
              <span>Присоединяться к групповым работам</span>
            </label>
            <Field label="Кто может обновлять групповую работу">
              <select
                value={form.updatePolicy}
                onChange={(event) => set('updatePolicy', event.target.value as Assignment['updatePolicy'])}
                disabled={form.mode === 'individual'}
              >
                <option value="all">Все участники</option>
                <option value="creator">Только создатель команды</option>
              </select>
            </Field>
            <Notice>
              У каждого участника свои демонстрационные логин и код. Работа команды остаётся одной.
            </Notice>
            {existing?.status === 'revoked' && (
              <Notice tone="warning" title="Ссылка отозвана">
                Настройки можно сохранить, но приём останется закрытым. Для нового приёма создайте другое
                задание.
              </Notice>
            )}
          </div>
        </div>
        <div className="reception-form-footer">
          <Link className="button secondary" to={base}>
            Отмена
          </Link>
          <Button type="submit" variant="primary">
            {editing ? 'Сохранить изменения' : isLink ? 'Создать ссылку' : 'Создать задание'}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function InboxPage() {
  const { state, mutate, notify } = useStore();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [filter, setFilter] = useState('attention');
  const [selected, setSelected] = useState<string[]>([]);
  const [action, setAction] = useState<{ kind: 'approve' | 'delete' | 'reject'; ids: string[] } | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const allCheckbox = useRef<HTMLInputElement>(null);
  const mobileAllCheckbox = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const rows = state.works.filter(
    (work) =>
      !work.deletedAt &&
      latestStatus(work) !== 'draft' &&
      matches(state, work, query) &&
      (!group || work.groupId === group) &&
      (filter === 'all' ||
        (filter === 'attention'
          ? ['uploading', 'queued', 'pending', 'checking', 'blocked', 'error'].includes(latestStatus(work))
          : latestStatus(work) === filter)),
  );
  const allSelected = rows.length > 0 && rows.every((work) => selected.includes(work.id));
  const visibleSelected = rows.filter((work) => selected.includes(work.id));
  const eligible = visibleSelected.filter(
    (work) => latestStatus(work) === 'pending' && work.status !== 'blocked',
  );
  const currentActionWorks = state.works.filter((work) => action?.ids.includes(work.id) && !work.deletedAt);
  const eligibleAction = currentActionWorks.filter(
    (work) => latestStatus(work) === 'pending' && work.status !== 'blocked',
  );
  useEffect(() => {
    for (const checkbox of [allCheckbox.current, mobileAllCheckbox.current])
      if (checkbox) checkbox.indeterminate = !allSelected && visibleSelected.length > 0;
  }, [allSelected, visibleSelected.length]);

  function checkWork(work: Work) {
    if (busy) return;
    if (['uploading', 'queued', 'error'].includes(latestStatus(work))) {
      const started = mutate((draft) => {
        const current = draft.works.find((item) => item.id === work.id && !item.deletedAt);
        if (!current) throw new Error('Работа больше не доступна.');
        const version = current.versions.at(-1)!;
        if (current.status === 'blocked' || version.status === 'blocked')
          throw new Error('Работа находится в карантине. Откройте отчёт проверки.');
        if (version.status === 'ready') return;
        version.status = 'checking';
        if (!current.versions.some((item) => item.status === 'ready')) current.status = 'checking';
        logEvent(draft, 'Начата демонстрация проверки', current.title, 'info', current.id);
      });
      if (!started) return;
    }
    setBusy(work.id);
    timer.current = setTimeout(() => {
      const ok = mutate((draft) => simulateCheck(draft, work.id));
      setBusy(null);
      if (ok)
        notify(
          latestStatus(work) === 'blocked'
            ? 'Повторён сценарий: работа остаётся в карантине.'
            : 'Демонстрация проверки завершена. Работу можно одобрить.',
        );
    }, 650);
  }

  function performAction() {
    if (!action) return;
    const ids = currentActionWorks.map((work) => work.id);
    const success = mutate((draft) => {
      if (action.kind === 'approve') approveWorks(draft, ids);
      if (action.kind === 'delete') trashWorks(draft, ids);
      if (action.kind === 'reject') {
        let changed = 0;
        for (const work of draft.works.filter((item) => ids.includes(item.id))) {
          const version = work.versions.at(-1)!;
          if (
            work.status === 'blocked' ||
            !['pending', 'checking', 'queued', 'error'].includes(version.status)
          )
            continue;
          version.status = 'rejected';
          if (!work.versions.some((item) => item.status === 'ready')) work.status = 'rejected';
          if (reason.trim()) work.comment = `Причина отклонения: ${reason.trim()}`;
          changed++;
        }
        if (!changed)
          throw new Error(
            'Состояние работы изменилось. Отклонить можно только поступления, ожидающие решения.',
          );
        logEvent(draft, 'Работы отклонены', reason.trim());
      }
    });
    if (success) {
      if (action.kind === 'delete')
        notify(
          'Работы перемещены в корзину.',
          () => {
            mutate((draft) => restoreWorks(draft, ids));
            notify('Перемещение отменено.');
          },
          10000,
        );
      else
        notify(
          action.kind === 'approve' ? `Одобрено работ: ${eligibleAction.length}.` : 'Решение сохранено.',
        );
      setSelected([]);
      setAction(null);
      setReason('');
    }
  }

  function workActions(work: Work) {
    const status = latestStatus(work);
    const quarantined = work.status === 'blocked' || status === 'blocked';
    return (
      <div className="reception-row-actions">
        <Link className="text-link" to={`/security/report/${work.id}`}>
          Отчёт <ArrowUpRight size={14} />
        </Link>
        {status === 'pending' && !quarantined && (
          <Button variant="primary" onClick={() => setAction({ kind: 'approve', ids: [work.id] })}>
            Одобрить
          </Button>
        )}
        {['uploading', 'queued', 'checking', 'error'].includes(status) && !quarantined && (
          <Button disabled={Boolean(busy)} onClick={() => checkWork(work)}>
            {busy === work.id
              ? 'Демонстрация…'
              : status === 'error'
                ? 'Повторить обработку (демо)'
                : status === 'uploading'
                  ? 'Завершить загрузку (демо)'
                  : status === 'queued'
                    ? 'Начать проверку (демо)'
                    : 'Смоделировать проверку'}
          </Button>
        )}
        <ActionMenu label={`Действия с работой: ${work.title}`}>
          {['pending', 'checking', 'queued', 'error'].includes(status) && !quarantined && (
            <button
              onClick={() => {
                setReason('');
                setAction({ kind: 'reject', ids: [work.id] });
              }}
            >
              Отклонить
            </button>
          )}
          <button
            className="reception-danger-text"
            onClick={() => setAction({ kind: 'delete', ids: [work.id] })}
          >
            В корзину
          </button>
        </ActionMenu>
      </div>
    );
  }

  return (
    <div className="page reception-page">
      <PageHeader
        title="Входящие работы"
        description="Новые работы и версии, которым нужно ваше решение."
        actions={
          <Link className="button secondary" to="/links">
            Ссылки для сдачи
          </Link>
        }
      />
      <div className="toolbar reception-toolbar">
        <SearchField
          value={query}
          onChange={setQuery}
          label="Поиск входящих работ"
          placeholder="Название, ученик или номер работы…"
        />
        <select
          aria-label="Группа входящих работ"
          value={group}
          onChange={(event) => {
            setGroup(event.target.value);
            setSelected([]);
          }}
        >
          <option value="">Все группы</option>
          {state.groups.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Статус входящих работ"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
            setSelected([]);
          }}
        >
          <option value="attention">Требуют решения</option>
          <option value="all">Все статусы</option>
          {(
            [
              'uploading',
              'queued',
              'checking',
              'pending',
              'ready',
              'blocked',
              'rejected',
              'error',
            ] as WorkStatus[]
          ).map((status) => (
            <option key={status} value={status}>
              {statusLabels[status]}
            </option>
          ))}
        </select>
        <Button
          onClick={() => {
            setQuery('');
            setGroup('');
            setFilter('attention');
            setSelected([]);
          }}
        >
          Сбросить
        </Button>
      </div>
      <div className="reception-selection">
        <span>{visibleSelected.length ? `Выбрано: ${visibleSelected.length}` : `Работ: ${rows.length}`}</span>
        <div className="actions">
          <Button
            variant="primary"
            disabled={!eligible.length}
            onClick={() => setAction({ kind: 'approve', ids: visibleSelected.map((work) => work.id) })}
          >
            Одобрить выбранные{eligible.length ? ` (${eligible.length})` : ''}
          </Button>
          {visibleSelected.length > 0 && (
            <Button
              variant="danger"
              icon={<Trash2 size={15} />}
              onClick={() => setAction({ kind: 'delete', ids: visibleSelected.map((work) => work.id) })}
            >
              В корзину ({visibleSelected.length})
            </Button>
          )}
        </div>
      </div>
      {rows.length ? (
        <>
          <div className="reception-desktop-list">
            <Table label="Входящие работы">
              <thead>
                <tr>
                  <th className="reception-checkbox-cell" scope="col">
                    <input
                      ref={allCheckbox}
                      type="checkbox"
                      aria-label="Выбрать все входящие работы"
                      checked={allSelected}
                      onChange={() => setSelected(allSelected ? [] : rows.map((work) => work.id))}
                    />
                  </th>
                  <th scope="col">Работа</th>
                  <th scope="col">Ученик / группа</th>
                  <th scope="col">Версия</th>
                  <th scope="col">Состояние</th>
                  <th scope="col">Действия</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((work) => (
                  <tr key={work.id} className={selected.includes(work.id) ? 'is-selected' : ''}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Выбрать ${work.title}`}
                        checked={selected.includes(work.id)}
                        onChange={(event) =>
                          setSelected((current) =>
                            event.target.checked
                              ? [...current, work.id]
                              : current.filter((item) => item !== work.id),
                          )
                        }
                      />
                    </td>
                    <td>
                      <Link className="text-link reception-title" to={`/work/${work.id}`}>
                        {work.title}
                      </Link>
                      <small className="reception-row-note">
                        {work.number} · {typeLabels[work.type]}
                      </small>
                    </td>
                    <td>
                      {names(state, work)}
                      <small className="reception-row-note">{groupName(state, work.groupId)}</small>
                    </td>
                    <td>
                      v{work.versions.at(-1)!.number}
                      <small className="reception-row-note">{formatDate(work.updatedAt)}</small>
                    </td>
                    <td>
                      <Status status={latestStatus(work)} />
                    </td>
                    <td>{workActions(work)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <div className="reception-mobile-list">
            <label className="reception-mobile-select-all">
              <input
                ref={mobileAllCheckbox}
                type="checkbox"
                aria-label="Выбрать все входящие работы"
                checked={allSelected}
                onChange={() => setSelected(allSelected ? [] : rows.map((work) => work.id))}
              />
              Выбрать все
            </label>
            <ul className="reception-mobile-items" aria-label="Входящие работы">
              {rows.map((work) => (
                <li
                  className={`reception-mobile-card ${selected.includes(work.id) ? 'is-selected' : ''}`}
                  key={work.id}
                >
                  <div className="reception-mobile-check-heading">
                    <input
                      type="checkbox"
                      aria-label={`Выбрать ${work.title}`}
                      checked={selected.includes(work.id)}
                      onChange={(event) =>
                        setSelected((current) =>
                          event.target.checked
                            ? [...current, work.id]
                            : current.filter((item) => item !== work.id),
                        )
                      }
                    />
                    <div>
                      <h2>
                        <Link className="text-link" to={`/work/${work.id}`}>
                          {work.title}
                        </Link>
                      </h2>
                      <p className="reception-row-note">
                        {work.number} · {typeLabels[work.type]}
                      </p>
                    </div>
                  </div>
                  <p>
                    {names(state, work)} · {groupName(state, work.groupId)}
                  </p>
                  <div className="reception-mobile-heading">
                    <small>
                      v{work.versions.at(-1)!.number} · {formatDate(work.updatedAt)}
                    </small>
                    <Status status={latestStatus(work)} />
                  </div>
                  {workActions(work)}
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : (
        <EmptyState
          title="Входящих работ нет"
          description="Все работы в выбранной категории обработаны. Новую тестовую работу можно отправить через форму ученика."
          action={
            <Link className="button primary" to="/submit/history-project">
              Открыть форму ученика
            </Link>
          }
        />
      )}
      <DemoCheckNotice />
      {action && (
        <Modal
          title={
            action.kind === 'approve'
              ? `Одобрить работы (${eligibleAction.length})?`
              : action.kind === 'delete'
                ? 'Переместить работы в корзину?'
                : 'Отклонить работу?'
          }
          onClose={() => setAction(null)}
        >
          <ul className="reception-confirm-list">
            {currentActionWorks.map((work) => (
              <li key={work.id}>
                <span>{work.title}</span>
                <Status status={latestStatus(work)} />
              </li>
            ))}
          </ul>
          {action.kind === 'approve' && (
            <Notice tone="warning">
              Будут одобрены только версии со статусом «Ожидает одобрения». Заблокированные и ещё не
              проверенные работы исключаются. Это демонстрационное решение.
            </Notice>
          )}
          {action.kind === 'delete' && (
            <p>Работы можно восстановить из корзины или отменить перемещение в течение 10 секунд.</p>
          )}
          {action.kind === 'reject' && (
            <Field label="Причина отклонения">
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                rows={4}
                maxLength={1000}
                placeholder="Что нужно исправить"
              />
            </Field>
          )}
          <div className="modal-actions">
            <Button onClick={() => setAction(null)}>Отмена</Button>
            <Button
              variant={action.kind === 'delete' ? 'danger' : 'primary'}
              disabled={action.kind === 'approve' && !eligibleAction.length}
              onClick={performAction}
            >
              {action.kind === 'approve'
                ? 'Подтвердить одобрение'
                : action.kind === 'delete'
                  ? 'В корзину'
                  : 'Отклонить работу'}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function SecurityPage({ mode }: { mode: 'quarantine' | 'reports' | 'events' }) {
  const { state, mutate, notify } = useStore();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [eventId, setEventId] = useState<string | null>(null);
  const [repeatId, setRepeatId] = useState<string | null>(null);
  const selectedEvent = state.events.find((event) => event.id === eventId);
  const workToDelete = state.works.find((work) => work.id === deleteId);
  const title =
    mode === 'quarantine' ? 'Карантин' : mode === 'reports' ? 'Отчёты проверок' : 'Журнал событий';
  const works = state.works.filter(
    (work) =>
      !work.deletedAt &&
      latestStatus(work) !== 'draft' &&
      matches(state, work, query) &&
      (mode !== 'quarantine' || latestStatus(work) === 'blocked' || work.status === 'blocked') &&
      (filter === 'all' || latestStatus(work) === filter),
  );
  const events = state.events.filter(
    (event) =>
      `${event.title} ${event.detail} ${event.service}`
        .toLocaleLowerCase('ru')
        .includes(query.toLocaleLowerCase('ru').trim()) &&
      (filter === 'all' || event.level === filter),
  );

  useEffect(() => {
    setQuery('');
    setFilter('all');
    setDeleteId(null);
    setRepeatId(null);
    setEventId(null);
  }, [mode]);

  function reportActions(work: Work) {
    return (
      <div className="reception-row-actions">
        <Link className="text-link" to={`/security/report/${work.id}`}>
          Открыть отчёт <ArrowUpRight size={14} />
        </Link>
        {mode === 'quarantine' && (
          <>
            <Button variant="ghost" onClick={() => setRepeatId(work.id)}>
              Повторить проверку
            </Button>
            <Button
              variant="ghost"
              className="reception-danger-text"
              aria-label={`В корзину: ${work.title}`}
              icon={<Trash2 size={16} />}
              onClick={() => setDeleteId(work.id)}
            />
          </>
        )}
      </div>
    );
  }
  return (
    <div className="page reception-page">
      <PageHeader
        title={title}
        description={
          mode === 'quarantine'
            ? 'Работы с предупреждениями. Просмотр активного содержимого недоступен.'
            : mode === 'reports'
              ? 'История демонстрационных результатов по работам и версиям.'
              : 'События, предупреждения и решения в этой демоверсии.'
        }
      />
      <div className="toolbar reception-toolbar">
        <SearchField
          value={query}
          onChange={setQuery}
          label={mode === 'events' ? 'Поиск по событиям' : 'Поиск по отчётам'}
          placeholder={mode === 'events' ? 'Поиск по событию…' : 'Название или номер работы…'}
        />
        {mode !== 'quarantine' && (
          <select
            aria-label={mode === 'events' ? 'Уровень события' : 'Состояние проверки'}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="all">{mode === 'events' ? 'Все уровни' : 'Все состояния'}</option>
            {mode === 'events' ? (
              <>
                <option value="info">Информация</option>
                <option value="warning">Предупреждение</option>
                <option value="error">Ошибка</option>
              </>
            ) : (
              (
                [
                  'ready',
                  'pending',
                  'uploading',
                  'queued',
                  'checking',
                  'blocked',
                  'rejected',
                  'error',
                ] as WorkStatus[]
              ).map((status) => (
                <option key={status} value={status}>
                  {statusLabels[status]}
                </option>
              ))
            )}
          </select>
        )}
        <Button
          onClick={() => {
            setQuery('');
            setFilter('all');
          }}
        >
          Сбросить
        </Button>
      </div>
      {mode === 'events' ? (
        events.length ? (
          <Table label="Системные события">
            <thead>
              <tr>
                <th scope="col">Дата и время</th>
                <th scope="col">Уровень</th>
                <th scope="col">Событие</th>
                <th scope="col">Сервис</th>
                <th scope="col">Действие</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td>
                    {formatDate(event.date)}
                    <small className="reception-row-note">
                      {new Date(event.date).toLocaleTimeString('ru-RU', {
                        hour: '2-digit',
                        minute: '2-digit',
                        timeZone: 'Europe/Moscow',
                      })}{' '}
                      МСК
                    </small>
                  </td>
                  <td>
                    <span className={`reception-event-level ${event.level}`}>
                      {event.level === 'info'
                        ? 'Информация'
                        : event.level === 'warning'
                          ? 'Предупреждение'
                          : 'Ошибка'}
                    </span>
                  </td>
                  <td>
                    <strong className="reception-title">{event.title}</strong>
                    <small className="reception-row-note reception-truncated">{event.detail}</small>
                  </td>
                  <td>{event.service}</td>
                  <td>
                    <Button variant="ghost" onClick={() => setEventId(event.id)}>
                      Подробнее
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <EmptyState
            title="События не найдены"
            description="Попробуйте другой запрос или уровень события."
          />
        )
      ) : works.length ? (
        <>
          <div className="reception-desktop-list">
            <Table label={title}>
              <thead>
                <tr>
                  <th scope="col">Работа</th>
                  <th scope="col">Файл / версия</th>
                  <th scope="col">Состояние</th>
                  <th scope="col">Действия</th>
                </tr>
              </thead>
              <tbody>
                {works.map((work) => (
                  <tr key={work.id}>
                    <td>
                      <Link className="text-link reception-title" to={`/security/report/${work.id}`}>
                        {work.title}
                      </Link>
                      <small className="reception-row-note">
                        {work.number} · {groupName(state, work.groupId)}
                      </small>
                    </td>
                    <td>
                      {work.versions.at(-1)?.file?.name || 'Материал в архиве'}
                      <small className="reception-row-note">
                        Версия {work.versions.at(-1)?.number} · {formatDate(work.updatedAt)}
                      </small>
                    </td>
                    <td>
                      <Status status={latestStatus(work)} />
                    </td>
                    <td>{reportActions(work)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <ul className="reception-mobile-list" aria-label={title}>
            {works.map((work) => (
              <li className="reception-mobile-card" key={work.id}>
                <h2>
                  <Link className="text-link" to={`/security/report/${work.id}`}>
                    {work.title}
                  </Link>
                </h2>
                <p>
                  {work.number} · {groupName(state, work.groupId)}
                </p>
                <p>{work.versions.at(-1)?.file?.name || 'Материал в архиве'}</p>
                <div className="reception-mobile-heading">
                  <small>
                    Версия {work.versions.at(-1)?.number} · {formatDate(work.updatedAt)}
                  </small>
                  <Status status={latestStatus(work)} />
                </div>
                {reportActions(work)}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyState
          title={mode === 'quarantine' ? 'Карантин пуст' : 'Отчёты не найдены'}
          description={
            mode === 'quarantine'
              ? 'В демоданных нет работ с предупреждениями для выбранного запроса.'
              : 'Измените условия поиска.'
          }
        />
      )}
      {mode !== 'events' && <DemoCheckNotice />}
      {workToDelete && (
        <Confirm
          title="Переместить работу в корзину?"
          description={`«${workToDelete.title}» останется заблокированной. Перемещение не запускает файл и не снимает предупреждение.`}
          confirm="В корзину"
          danger
          onClose={() => setDeleteId(null)}
          onConfirm={() => {
            const workId = workToDelete.id;
            if (mutate((draft) => trashWorks(draft, [workId]))) {
              setDeleteId(null);
              notify(
                'Работа перемещена в корзину.',
                () => {
                  mutate((draft) => restoreWorks(draft, [workId]));
                  notify('Перемещение отменено.');
                },
                10000,
              );
            }
          }}
        />
      )}
      {repeatId && (
        <Confirm
          title="Повторить демонстрацию проверки?"
          description="Настоящие сканеры не подключены. Для этого примера повторится сценарий с предупреждением; работа останется в карантине."
          confirm="Повторить сценарий"
          onClose={() => setRepeatId(null)}
          onConfirm={() => {
            if (mutate((draft) => simulateCheck(draft, repeatId))) {
              setRepeatId(null);
              notify('Сценарий повторён. Работа остаётся в карантине.');
            }
          }}
        />
      )}
      {selectedEvent && (
        <Modal title={selectedEvent.title} onClose={() => setEventId(null)}>
          <p className="muted">
            {formatDate(selectedEvent.date)} · {selectedEvent.service}
          </p>
          <Notice
            tone={
              selectedEvent.level === 'error'
                ? 'danger'
                : selectedEvent.level === 'warning'
                  ? 'warning'
                  : 'info'
            }
          >
            {selectedEvent.detail || 'Дополнительных сведений нет.'}
          </Notice>
          <p>Это событие локальной демонстрации. Реальная инфраструктура не подключена.</p>
          <div className="modal-actions">
            <Button onClick={() => setEventId(null)}>Закрыть</Button>
            {selectedEvent.workId &&
              state.works.some((work) => work.id === selectedEvent.workId && !work.deletedAt) && (
                <Link
                  className="button primary"
                  to={`/work/${selectedEvent.workId}`}
                  onClick={() => setEventId(null)}
                >
                  Перейти к работе
                </Link>
              )}
          </div>
        </Modal>
      )}
    </div>
  );
}

export function SecurityReportPage() {
  const { id } = useParams();
  const { state, mutate, notify } = useStore();
  const work = state.works.find((item) => item.id === id && !item.deletedAt);
  const [confirm, setConfirm] = useState<'approve' | 'repeat' | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  if (!work)
    return (
      <div className="page">
        <PageHeader title="Отчёт не найден" />
        <EmptyState
          title="Работа недоступна"
          description="Она могла быть перемещена в корзину."
          action={
            <Link className="button primary" to="/security/reports">
              К отчётам
            </Link>
          }
        />
      </div>
    );
  const status = latestStatus(work);
  const blocked = status === 'blocked' || work.status === 'blocked';
  const version = work.versions.at(-1)!;
  const pendingCheck = ['uploading', 'queued', 'checking'].includes(status);
  const checkEvent = state.events.find(
    (event) =>
      event.workId === work.id && /проверк|карантин|подозрительн/i.test(`${event.title} ${event.detail}`),
  );
  const rows = [
    [
      'Структура файла',
      blocked
        ? 'Пример предупреждения'
        : status === 'error'
          ? 'Ошибка обработки (демо)'
          : pendingCheck
            ? 'Ожидает демонстрации'
            : 'Демонстрация завершена',
      blocked
        ? 'В тестовом сценарии обнаружен неподдерживаемый файл.'
        : 'Реальное содержимое не анализируется.',
    ],
    [
      'Содержимое архива',
      blocked ? 'Пример предупреждения' : 'Архив не распаковывался',
      'Загруженные архивы никогда не раскрываются в браузере.',
    ],
    ['GitHub Actions', 'Не запускался', 'Показан пример этапа будущей серверной проверки.'],
    ['ClamAV', 'Не подключён', 'Антивирусное сканирование не выполнялось.'],
    ['Semgrep', 'Не подключён', 'Анализ кода не выполнялся.'],
    ['GigaChat API', 'Не подключён', 'Внешний API не используется.'],
  ];
  function run() {
    if (busy || !work) return;
    setConfirm(null);
    setBusy(true);
    timer.current = setTimeout(() => {
      if (mutate((draft) => simulateCheck(draft, work.id)))
        notify(blocked ? 'Работа остаётся в карантине.' : 'Демонстрация проверки завершена.');
      setBusy(false);
    }, 650);
  }

  return (
    <div className="page reception-page">
      <PageHeader
        title="Отчёт проверки"
        description={`${work.number} · ${work.title} · версия ${version.number}`}
        back={{
          to: blocked ? '/security/quarantine' : '/security/reports',
          label: blocked ? 'Карантин' : 'Отчёты проверок',
        }}
        actions={
          <Link className="button secondary" to={`/work/${work.id}`}>
            Карточка работы
          </Link>
        }
      />
      <DemoCheckNotice />
      <section className="panel reception-report">
        <div className="reception-report-heading">
          <div className="reception-report-identity">
            <ShieldCheck size={22} strokeWidth={1.6} />
            <div>
              <h2>{work.title}</h2>
              <p>
                {version.file?.name || typeLabels[work.type]}
                {version.file && ` · ${formatBytes(version.file.size)}`}
              </p>
            </div>
          </div>
          <Status status={status} />
        </div>
        <dl className="reception-report-meta">
          <div>
            <dt>Файл в демозаписи</dt>
            <dd>{version.file?.name || 'Без прикреплённого файла'}</dd>
          </div>
          <div>
            <dt>Дата версии</dt>
            <dd>{formatDate(version.date)}</dd>
          </div>
          <div>
            <dt>Последнее событие проверки</dt>
            <dd>
              {checkEvent
                ? `${formatDate(checkEvent.date)} · ${new Date(checkEvent.date).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' })} МСК`
                : 'Сценарий ещё не запускался'}
            </dd>
          </div>
        </dl>
        {blocked && (
          <Notice tone="danger" title="Сценарий: работа заблокирована">
            В этом примере есть предупреждение о содержимом. Обычное и массовое одобрение недоступны.
            Повторение демонстрации не снимает карантин.
          </Notice>
        )}
        {status === 'error' && !blocked && (
          <Notice tone="danger" title="Сценарий: ошибка обработки">
            Обработка этой демонстрационной записи не завершена. Повторите сценарий проверки; одобрение до его
            завершения недоступно.
          </Notice>
        )}
        <Table label="Этапы демонстрационной проверки">
          <thead>
            <tr>
              <th scope="col">Этап</th>
              <th scope="col">Состояние в демоверсии</th>
              <th scope="col">Пояснение</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([stage, result, detail]) => (
              <tr key={stage}>
                <td>
                  <strong>{stage}</strong>
                </td>
                <td>{result}</td>
                <td className="reception-report-detail">{detail}</td>
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="reception-recommendation">
          <strong>Рекомендация: </strong>
          {blocked
            ? 'Запросите исправленный файл или переместите работу в корзину. Активное содержимое не открывается.'
            : pendingCheck || status === 'error'
              ? 'Завершите демонстрацию проверки перед решением об одобрении.'
              : status === 'ready'
                ? 'Одобренная версия сохранена. Повторный демонстрационный отчёт не отменяет одобрение.'
                : 'Просмотрите сведения о работе и примите решение. Результат в этой версии является демонстрационным.'}
        </p>
        {busy && (
          <div role="status" className="reception-scan-progress">
            <progress aria-label="Демонстрация проверки" />
            <span>Показываем демонстрационный сценарий…</span>
          </div>
        )}
        <div className="reception-form-footer">
          <div className="actions">
            <Button
              icon={<RefreshCw size={15} />}
              disabled={busy}
              onClick={() => (blocked ? setConfirm('repeat') : run())}
            >
              {status === 'checking' ? 'Смоделировать проверку' : 'Повторить демонстрацию проверки'}
            </Button>
            <Button
              icon={<ArrowDownToLine size={15} />}
              onClick={() =>
                downloadText(
                  `${work.number}-demo-report.txt`,
                  `ARHIV — демонстрационный отчёт\nРабота: ${work.title}\nВерсия: ${version.number}\nСостояние: ${statusLabels[status]}\n\nРеальный анализ файла не выполнялся.\n\n${rows.map((row) => row.join(' — ')).join('\n')}`,
                )
              }
            >
              Скачать демоотчёт
            </Button>
          </div>
          {!blocked && status === 'pending' && (
            <Button variant="primary" onClick={() => setConfirm('approve')}>
              Одобрить работу
            </Button>
          )}
        </div>
      </section>
      {confirm === 'approve' && (
        <Confirm
          title="Одобрить работу?"
          description="Новая версия станет основной в локальной демоверсии. Показанный отчёт не является настоящей проверкой безопасности."
          confirm="Подтвердить одобрение"
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            if (mutate((draft) => approveWorks(draft, [work.id]))) {
              setConfirm(null);
              notify('Работа одобрена.');
            }
          }}
        />
      )}
      {confirm === 'repeat' && (
        <Confirm
          title="Повторить сценарий карантина?"
          description="Реальное сканирование не выполняется. Работа останется заблокированной."
          confirm="Повторить сценарий"
          onClose={() => setConfirm(null)}
          onConfirm={run}
        />
      )}
    </div>
  );
}
