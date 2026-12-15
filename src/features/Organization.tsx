import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Plus,
  RotateCcw,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import {
  ArrowLink,
  Button,
  Confirm,
  EmptyState,
  Field,
  Modal,
  Notice,
  PageHeader,
  SearchField,
  Status,
  Table,
} from '../components/ui';
import { Cover } from '../components/Cover';
import { copyText, localLink } from '../data/clipboard';
import { downloadText, formatDate, id, logEvent } from '../data/operations';
import {
  statusLabels,
  statuses,
  typeLabels,
  workTypes,
  type DemoState,
  type Student,
  type Work,
  type WorkStatus,
} from '../data/schema';
import { useStore } from '../data/store';
import './organization.css';

type Group = DemoState['groups'][number];
type Section = 'students' | 'groups' | 'teams' | 'statistics' | 'trash';
type AccessAction = { kind: 'regenerate' | 'revoke'; studentIds: string[] };
interface StatisticRow {
  key: string;
  work: Work;
  authorId: string;
  authorName: string;
  groupId: string;
  groupName: string;
  status: WorkStatus;
  version: number;
  date: string;
  assignmentName: string;
  comment: string;
}

type StatisticSortKey = 'student' | 'work' | 'date' | 'status' | 'comment';
type StatisticSort = { key: StatisticSortKey; direction: 'asc' | 'desc' };
const statisticSortOptions: {
  value: string;
  key: StatisticSortKey;
  direction: StatisticSort['direction'];
  label: string;
}[] = [
  { value: 'new', key: 'date', direction: 'desc', label: 'Сначала новые' },
  { value: 'old', key: 'date', direction: 'asc', label: 'Сначала старые' },
  { value: 'student', key: 'student', direction: 'asc', label: 'По ученику · А–Я' },
  { value: 'student-desc', key: 'student', direction: 'desc', label: 'По ученику · Я–А' },
  { value: 'work', key: 'work', direction: 'asc', label: 'По работе · А–Я' },
  { value: 'work-desc', key: 'work', direction: 'desc', label: 'По работе · Я–А' },
  { value: 'status', key: 'status', direction: 'asc', label: 'По решению · А–Я' },
  { value: 'status-desc', key: 'status', direction: 'desc', label: 'По решению · Я–А' },
  { value: 'comment', key: 'comment', direction: 'asc', label: 'По комментарию · А–Я' },
  { value: 'comment-desc', key: 'comment', direction: 'desc', label: 'По комментарию · Я–А' },
];
const statisticDateTime = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Moscow',
});
const statisticShortDate = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'Europe/Moscow',
});

function useOwnerStateFocus(stateKey: string) {
  const pageRef = useRef<HTMLDivElement>(null);
  const returnSelectorRef = useRef('');
  const previousState = useRef('');
  useEffect(() => {
    const returning = Boolean(previousState.current) && !stateKey;
    previousState.current = stateKey;
    const frame = requestAnimationFrame(() => {
      if (stateKey) {
        const heading = pageRef.current?.querySelector('h1');
        if (heading) {
          heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
          window.scrollTo(0, 0);
        }
      } else if (returning && returnSelectorRef.current) {
        pageRef.current?.querySelector<HTMLElement>(returnSelectorRef.current)?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [stateKey]);
  return { pageRef, returnSelectorRef };
}

const normalized = (value: string) => value.trim().toLocaleLowerCase('ru-RU');
const compareText = (a: string, b: string) => a.localeCompare(b, 'ru-RU', { numeric: true });
const makeCode = () => `DEMO-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
const activeWorks = (state: DemoState) => state.works.filter((work) => !work.deletedAt);
const ownWorks = (state: DemoState, studentId: string) =>
  activeWorks(state).filter((work) => work.authors.includes(studentId));
function groupWorks(state: DemoState, groupId: string) {
  const memberIds = new Set(
    state.students.filter((student) => student.groupId === groupId).map((student) => student.id),
  );
  return activeWorks(state).filter(
    (work) => work.groupId === groupId || work.authors.some((author) => memberIds.has(author)),
  );
}
function numberWithWord(count: number, one: string, few: string, many: string) {
  const last = count % 10;
  const teen = count % 100 >= 11 && count % 100 <= 14;
  return `${count} ${!teen && last === 1 ? one : !teen && last >= 2 && last <= 4 ? few : many}`;
}

// Pure selectors are exported for regression tests of shared-work attribution.
// eslint-disable-next-line react-refresh/only-export-components
export function getStatisticsRows(state: DemoState): StatisticRow[] {
  return activeWorks(state).flatMap((work) =>
    [...new Set(work.authors)].map((authorId) => {
      const author = state.students.find((student) => student.id === authorId);
      const groupId = author?.groupId || work.groupId;
      const latest = work.versions.at(-1);
      return {
        key: `${work.id}:${authorId}`,
        work,
        authorId,
        authorName: author?.name || 'Участник без профиля',
        groupId,
        groupName: state.groups.find((group) => group.id === groupId)?.name || 'Без группы',
        status: latest?.status || work.status,
        version: latest?.number || 1,
        date: latest?.date || work.updatedAt,
        assignmentName:
          state.assignments.find((assignment) => assignment.id === work.assignmentId)?.title || 'Без задания',
        comment: work.participantComments[authorId] || '',
      };
    }),
  );
}

// Neutralize spreadsheet formulas before quoting fields; uploaded text is never evaluated.
// eslint-disable-next-line react-refresh/only-export-components
export function safeCsvCell(value: string | number): string {
  const text = String(value).replaceAll('\0', '');
  const protectedText = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(text) ? `'${text}` : text;
  return `"${protectedText.replaceAll('"', '""')}"`;
}

function Avatar({ name }: { name: string }) {
  return (
    <span className="org-avatar" aria-hidden="true">
      {name.match(/\d+/)?.[0].slice(-2) ||
        name
          .split(/\s+/)
          .map((part) => part[0])
          .join('')
          .slice(0, 2)}
    </span>
  );
}

function SelectionCheckbox({
  label,
  checked,
  partial = false,
  disabled = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  partial?: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = partial;
  }, [partial]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onChange={onChange}
    />
  );
}

function GroupFilter({
  value,
  onChange,
  label = 'Фильтр по группе',
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}) {
  const { state } = useStore();
  return (
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Все группы</option>
      {state.groups.map((group) => (
        <option value={group.id} key={group.id}>
          {group.name}
        </option>
      ))}
    </select>
  );
}

function TypeFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <select
      aria-label="Фильтр по типу работы"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">Все типы</option>
      {workTypes.map((type) => (
        <option value={type} key={type}>
          {typeLabels[type]}
        </option>
      ))}
    </select>
  );
}

function ResetFilters({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="ghost" onClick={onClick}>
      Сбросить
    </Button>
  );
}

function GroupDialog({ group, onClose }: { group?: Group; onClose: () => void }) {
  const { state, mutate, notify } = useStore();
  const [name, setName] = useState(group?.name || '');
  const [description, setDescription] = useState(group?.description || '');
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Введите название группы.');
      return;
    }
    if (
      state.groups.some((item) => item.id !== group?.id && normalized(item.name) === normalized(cleanName))
    ) {
      setError('Группа с таким названием уже существует.');
      return;
    }
    if (!group && state.groups.length >= 100) {
      setError('В демоверсии можно создать до 100 групп.');
      return;
    }
    const success = mutate((draft) => {
      if (group) {
        const target = draft.groups.find((item) => item.id === group.id);
        if (!target) throw new Error('Группа больше не существует.');
        target.name = cleanName;
        target.description = description.trim();
      } else draft.groups.push({ id: id('group'), name: cleanName, description: description.trim() });
      logEvent(draft, group ? 'Группа изменена' : 'Создана группа', cleanName);
    });
    if (success) {
      notify(group ? 'Изменения группы сохранены.' : 'Группа создана.');
      onClose();
    }
  }
  return (
    <Modal title={group ? 'Редактировать группу' : 'Создать группу'} onClose={onClose}>
      <form onSubmit={submit} className="org-form">
        <p className="muted">Объедините учеников и их работы в одну группу.</p>
        <Field label="Название группы" error={error}>
          <input
            autoFocus
            required
            maxLength={80}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError('');
            }}
            placeholder="Например, ИС-104"
          />
        </Field>
        <Field label="Описание">
          <textarea
            rows={3}
            maxLength={8000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Направление или учебный проект"
          />
        </Field>
        <div className="modal-actions">
          <Button type="button" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" variant="primary">
            {group ? 'Сохранить изменения' : 'Создать группу'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function StudentDialog({
  student,
  initialGroupId,
  onClose,
}: {
  student?: Student;
  initialGroupId?: string;
  onClose: () => void;
}) {
  const { state, mutate, notify } = useStore();
  const [name, setName] = useState(student?.name || '');
  const [groupId, setGroupId] = useState(student?.groupId || initialGroupId || state.groups[0]?.id || '');
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Введите вымышленное имя ученика.');
      return;
    }
    if (!state.groups.some((group) => group.id === groupId)) {
      setError('Выберите существующую группу.');
      return;
    }
    if (!student && state.students.length >= 1000) {
      setError('В демоверсии можно добавить до 1000 учеников.');
      return;
    }
    const success = mutate((draft) => {
      if (student) {
        const target = draft.students.find((item) => item.id === student.id);
        if (!target) throw new Error('Профиль больше не существует.');
        target.name = cleanName;
        target.groupId = groupId;
      } else
        draft.students.push({
          id: id('student'),
          name: cleanName,
          groupId,
          login: `demo-${crypto.randomUUID().slice(0, 8)}`,
          code: makeCode(),
          revoked: false,
        });
      logEvent(draft, student ? 'Профиль ученика изменён' : 'Добавлен ученик', cleanName);
    });
    if (success) {
      notify(student ? 'Профиль ученика обновлён.' : 'Ученик добавлен. Демо-код доступен в его профиле.');
      onClose();
    }
  }
  return (
    <Modal title={student ? 'Редактировать ученика' : 'Добавить ученика'} onClose={onClose}>
      <form onSubmit={submit} className="org-form">
        <Notice>Используйте вымышленное имя. Это локальная демонстрация без реальных данных учеников.</Notice>
        <Field label="Имя ученика" hint="Например, Ученик 07" error={error}>
          <input
            autoFocus
            required
            maxLength={120}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError('');
            }}
          />
        </Field>
        <Field label="Группа">
          <select required value={groupId} onChange={(event) => setGroupId(event.target.value)}>
            <option value="" disabled>
              Выберите группу
            </option>
            {state.groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
        </Field>
        {!state.groups.length && (
          <p>
            Сначала{' '}
            <Link className="text-link" to="/groups" onClick={onClose}>
              создайте группу
            </Link>
            .
          </p>
        )}
        <div className="modal-actions">
          <Button type="button" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" variant="primary" disabled={!state.groups.length}>
            {student ? 'Сохранить изменения' : 'Добавить ученика'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function StudentRows({ students }: { students: Student[] }) {
  const { state } = useStore();
  return (
    <Table label="Ученики и их работы">
      <thead>
        <tr>
          <th scope="col">Ученик</th>
          <th scope="col">Группа</th>
          <th scope="col">Работы</th>
          <th scope="col">
            <span className="visually-hidden">Действия</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {students.map((student) => {
          const works = ownWorks(state, student.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          return (
            <tr key={student.id}>
              <td>
                <div className="org-identity">
                  <Avatar name={student.name} />
                  <div className="org-cell-text">
                    <Link to={`/students/${student.id}`} className="org-name">
                      {student.name}
                    </Link>
                    <span className="org-subline">
                      {works[0]?.title || 'Пока нет работ'}
                      {student.revoked ? ' · доступ отозван' : ''}
                    </span>
                  </div>
                </div>
              </td>
              <td>
                <Link className="text-link" to={`/groups/${student.groupId}`}>
                  {state.groups.find((group) => group.id === student.groupId)?.name || 'Без группы'}
                </Link>
              </td>
              <td className="org-nowrap">{numberWithWord(works.length, 'работа', 'работы', 'работ')}</td>
              <td>
                <ArrowLink to={`/students/${student.id}`}>Открыть</ArrowLink>
              </td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

function StudentsPage() {
  const { state } = useStore();
  const [query, setQuery] = useState('');
  const [groupId, setGroupId] = useState('');
  const [sort, setSort] = useState('name');
  const [adding, setAdding] = useState(false);
  const students = state.students
    .filter(
      (student) =>
        (!groupId || student.groupId === groupId) &&
        normalized(
          `${student.name} ${student.login} ${state.groups.find((group) => group.id === student.groupId)?.name || ''}`,
        ).includes(normalized(query)),
    )
    .sort((a, b) =>
      sort === 'name'
        ? compareText(a.name, b.name)
        : ownWorks(state, b.id).length - ownWorks(state, a.id).length || compareText(a.name, b.name),
    );
  return (
    <div className="page organization-page">
      <PageHeader
        title="Ученики"
        description="Все авторы и их учебные работы."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setAdding(true)}>
            Добавить ученика
          </Button>
        }
      />
      <div className="toolbar org-toolbar">
        <SearchField
          value={query}
          onChange={setQuery}
          label="Поиск учеников"
          placeholder="Поиск ученика, группы…"
        />
        <GroupFilter value={groupId} onChange={setGroupId} />
        <select
          aria-label="Сортировка учеников"
          value={sort}
          onChange={(event) => setSort(event.target.value)}
        >
          <option value="name">По имени</option>
          <option value="works">Больше работ</option>
        </select>
        <ResetFilters
          onClick={() => {
            setQuery('');
            setGroupId('');
            setSort('name');
          }}
        />
      </div>
      {students.length ? (
        <StudentRows students={students} />
      ) : (
        <EmptyState
          title="Ученики не найдены"
          description="Измените поиск или добавьте вымышленного ученика."
          action={<Button onClick={() => setAdding(true)}>Добавить ученика</Button>}
        />
      )}
      <p className="org-caption">
        Показано {students.length} из {state.students.length}. Все имена в исходных данных вымышлены.
      </p>
      {adding && <StudentDialog initialGroupId={groupId} onClose={() => setAdding(false)} />}
    </div>
  );
}

function GroupsPage() {
  const { state } = useStore();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('name');
  const [editing, setEditing] = useState<Group | 'new' | null>(null);
  const groups = state.groups
    .map((group) => ({
      ...group,
      students: state.students.filter((student) => student.groupId === group.id).length,
      works: groupWorks(state, group.id),
    }))
    .filter((group) => normalized(`${group.name} ${group.description}`).includes(normalized(query)))
    .sort(
      (a, b) =>
        (sort === 'students'
          ? b.students - a.students
          : sort === 'works'
            ? b.works.length - a.works.length
            : 0) || compareText(a.name, b.name),
    );
  return (
    <div className="page organization-page">
      <PageHeader
        title="Группы"
        description="Соберите учеников и работы в удобную структуру."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
            Создать группу
          </Button>
        }
      />
      <div className="toolbar org-toolbar">
        <SearchField
          value={query}
          onChange={setQuery}
          label="Поиск групп"
          placeholder="Поиск по названию группы"
        />
        <select aria-label="Сортировка групп" value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="name">По названию</option>
          <option value="students">Больше учеников</option>
          <option value="works">Больше работ</option>
        </select>
        <ResetFilters
          onClick={() => {
            setQuery('');
            setSort('name');
          }}
        />
      </div>
      {groups.length ? (
        <Table label="Учебные группы">
          <thead>
            <tr>
              <th scope="col">Группа</th>
              <th scope="col">Ученики</th>
              <th scope="col">Работы</th>
              <th scope="col" className="org-secondary-column">
                Последняя сдача
              </th>
              <th scope="col">
                <span className="visually-hidden">Действия</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => {
              const latest = [...group.works].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
              return (
                <tr key={group.id}>
                  <td>
                    <div className="org-identity">
                      <span className="org-group-mark" aria-hidden="true">
                        Г
                      </span>
                      <div className="org-cell-text">
                        <Link className="org-name" to={`/groups/${group.id}`}>
                          {group.name}
                        </Link>
                        <span className="org-subline" title={group.description}>
                          {group.description || 'Описание не добавлено'}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td>{group.students}</td>
                  <td>{group.works.length}</td>
                  <td className="org-secondary-column org-nowrap">
                    {latest ? formatDate(latest.updatedAt) : '—'}
                  </td>
                  <td>
                    <div className="org-row-actions">
                      <ArrowLink to={`/groups/${group.id}`}>Открыть</ArrowLink>
                      <Button
                        variant="ghost"
                        aria-label={`Редактировать группу ${group.name}`}
                        icon={<Pencil size={15} />}
                        onClick={() => setEditing(group)}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      ) : (
        <EmptyState
          title="Группы не найдены"
          description="Попробуйте другое название или создайте новую группу."
          action={<Button onClick={() => setEditing('new')}>Создать группу</Button>}
        />
      )}
      <Notice title="Группы объединяют работы учеников">
        Количество учеников и работ рассчитывается по вашим локальным данным. Командная работа учитывается в
        каждой связанной группе один раз.
      </Notice>
      {editing && (
        <GroupDialog group={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}

function RelatedWorks({ works, emptyTitle = 'Пока нет работ' }: { works: Work[]; emptyTitle?: string }) {
  const { state } = useStore();
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [sort, setSort] = useState('new');
  const filtered = works
    .filter(
      (work) =>
        (!type || work.type === type) &&
        normalized(`${work.title} ${work.number}`).includes(normalized(query)),
    )
    .sort((a, b) =>
      sort === 'name' ? compareText(a.title, b.title) : b.updatedAt.localeCompare(a.updatedAt),
    );
  return (
    <>
      <div className="toolbar org-toolbar">
        <SearchField
          value={query}
          onChange={setQuery}
          label="Поиск связанных работ"
          placeholder="Поиск работы"
        />
        <TypeFilter value={type} onChange={setType} />
        <select aria-label="Сортировка работ" value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="new">Сначала новые</option>
          <option value="name">По названию</option>
        </select>
        <ResetFilters
          onClick={() => {
            setQuery('');
            setType('');
            setSort('new');
          }}
        />
      </div>
      {filtered.length ? (
        <div className="org-work-grid">
          {filtered.map((work) => (
            <article className="org-work-card" key={work.id}>
              <Link
                to={`/work/${work.id}`}
                className="org-cover-link"
                aria-label={`Открыть работу ${work.title}`}
              >
                <Cover work={work} />
              </Link>
              <div className="org-work-card-body">
                <span className="org-caption">
                  {typeLabels[work.type]} · {formatDate(work.updatedAt)}
                </span>
                <h2>
                  <Link to={`/work/${work.id}`}>{work.title}</Link>
                </h2>
                <p>
                  {work.authors
                    .map(
                      (author) => state.students.find((student) => student.id === author)?.name || 'Участник',
                    )
                    .join(', ')}
                </p>
                <div className="org-work-footer">
                  <ArrowLink to={`/work/${work.id}`}>Открыть</ArrowLink>
                  <Status status={work.status} />
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          title={query || type ? 'Работы не найдены' : emptyTitle}
          description={
            query || type
              ? 'Измените поиск или сбросьте фильтры.'
              : 'Связанные работы появятся здесь после добавления или сдачи.'
          }
        />
      )}
    </>
  );
}

export function GroupDetailPage() {
  const { id: groupId } = useParams();
  const { state } = useStore();
  const [tab, setTab] = useState<'students' | 'works'>('students');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const tabPrefix = useId();
  const group = state.groups.find((item) => item.id === groupId);
  if (!group)
    return (
      <div className="page organization-page">
        <PageHeader title="Группа не найдена" back={{ to: '/groups', label: 'Все группы' }} />
        <EmptyState title="Этой группы больше нет" action={<ArrowLink to="/groups">К группам</ArrowLink>} />
      </div>
    );
  const members = state.students.filter((student) => student.groupId === group.id);
  const works = groupWorks(state, group.id);
  const filtered = members
    .filter((student) => normalized(student.name).includes(normalized(query)))
    .sort((a, b) => compareText(a.name, b.name));
  return (
    <div className="page organization-page">
      <PageHeader
        title={group.name}
        description={`${group.description || 'Учебная группа'} · ${numberWithWord(members.length, 'ученик', 'ученика', 'учеников')} · ${numberWithWord(works.length, 'работа', 'работы', 'работ')}`}
        back={{ to: '/groups', label: 'Все группы' }}
        actions={
          <Button icon={<Pencil size={15} />} onClick={() => setEditing(true)}>
            Редактировать группу
          </Button>
        }
      />
      <div
        className="org-tabs"
        role="tablist"
        aria-label="Содержимое группы"
        onKeyDown={(event) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const next =
            event.key === 'Home'
              ? 'students'
              : event.key === 'End'
                ? 'works'
                : tab === 'students'
                  ? 'works'
                  : 'students';
          setTab(next);
          document.getElementById(`${tabPrefix}-${next}-tab`)?.focus();
        }}
      >
        {(['students', 'works'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            id={`${tabPrefix}-${value}-tab`}
            aria-controls={`${tabPrefix}-${value}-panel`}
            aria-selected={tab === value}
            tabIndex={tab === value ? 0 : -1}
            onClick={() => setTab(value)}
          >
            {value === 'students' ? `Ученики · ${members.length}` : `Работы · ${works.length}`}
          </button>
        ))}
      </div>
      <section
        role="tabpanel"
        id={`${tabPrefix}-${tab}-panel`}
        aria-labelledby={`${tabPrefix}-${tab}-tab`}
        className="org-tab-panel"
      >
        {tab === 'students' ? (
          <>
            <div className="toolbar org-toolbar">
              <SearchField
                value={query}
                onChange={setQuery}
                label="Поиск учеников группы"
                placeholder="Поиск ученика"
              />
              <Button variant="primary" icon={<Plus size={16} />} onClick={() => setAdding(true)}>
                Добавить ученика
              </Button>
            </div>
            {filtered.length ? (
              <StudentRows students={filtered} />
            ) : (
              <EmptyState
                title={query ? 'Ученики не найдены' : 'В группе пока нет учеников'}
                description={
                  query
                    ? 'Попробуйте другое имя.'
                    : 'Добавьте вымышленного ученика, чтобы продолжить демонстрацию.'
                }
                action={<Button onClick={() => setAdding(true)}>Добавить ученика</Button>}
              />
            )}
          </>
        ) : (
          <RelatedWorks works={works} />
        )}
      </section>
      <Notice title="Профиль и работы связаны">
        Изменения профиля отображаются в списках и статистике. Командная работа хранится в одном экземпляре;
        личные заметки об участниках доступны в статистике.
      </Notice>
      {adding && <StudentDialog initialGroupId={group.id} onClose={() => setAdding(false)} />}
      {editing && <GroupDialog group={group} onClose={() => setEditing(false)} />}
    </div>
  );
}

function AccessDialog({
  action,
  onClose,
  onRegenerated,
}: {
  action: AccessAction;
  onClose: () => void;
  onRegenerated?: (studentIds: string[]) => void;
}) {
  const { state, mutate, notify } = useStore();
  const students = state.students.filter((student) => action.studentIds.includes(student.id));
  function confirm() {
    const success = mutate((draft) => {
      const current = draft.students.filter((student) => action.studentIds.includes(student.id));
      if (!current.length) throw new Error('Участники больше не найдены.');
      for (const student of current) {
        if (action.kind === 'regenerate') {
          student.code = makeCode();
          student.revoked = false;
        } else student.revoked = true;
      }
      logEvent(
        draft,
        action.kind === 'regenerate' ? 'Выданы новые демо-коды' : 'Отозван локальный доступ',
        current.map((student) => student.name).join(', '),
      );
    });
    if (success) {
      notify(
        action.kind === 'regenerate'
          ? 'Новые демо-коды выданы. Предыдущие коды больше не принимаются в этой демонстрации.'
          : 'Доступ к обновлениям отозван в этой демонстрации.',
      );
      onClose();
      if (action.kind === 'regenerate') onRegenerated?.(action.studentIds);
    }
  }
  return (
    <Confirm
      title={action.kind === 'regenerate' ? 'Выдать новый код доступа?' : 'Отозвать доступ участника?'}
      description={
        action.kind === 'regenerate'
          ? 'Новый демо-код заменит прежний и снова разрешит вход в локальный профиль. Работы и состав команд сохранятся.'
          : 'Участник не сможет войти для обновления своих работ в этой демоверсии. Его работы и участие в командах сохранятся. Доступ можно вернуть новым кодом.'
      }
      confirm={action.kind === 'regenerate' ? 'Выдать новый код' : 'Отозвать доступ'}
      danger={action.kind === 'revoke'}
      onClose={onClose}
      onConfirm={confirm}
    >
      <ul className="org-confirm-list">
        {students.map((student) => (
          <li key={student.id}>{student.name}</li>
        ))}
      </ul>
      <p className="helper">
        Изменение относится ко всем работам выбранного участника только в этом браузере.
      </p>
    </Confirm>
  );
}

function CredentialsDialog({ studentIds, onClose }: { studentIds: string[]; onClose: () => void }) {
  const { state, notify } = useStore();
  return (
    <Modal title="Новые коды доступа" onClose={onClose}>
      <Notice>
        Это демонстрационные учётные данные. Они работают только с локальными данными этого браузера.
      </Notice>
      <div className="org-credentials-list">
        {state.students
          .filter((student) => studentIds.includes(student.id))
          .map((student) => (
            <section key={student.id}>
              <h3>{student.name}</h3>
              <dl className="org-facts">
                <div>
                  <dt>Логин</dt>
                  <dd>{student.login}</dd>
                </div>
                <div>
                  <dt>Код</dt>
                  <dd>
                    <code>{student.code}</code>
                  </dd>
                </div>
              </dl>
              <Button
                icon={<Copy size={15} />}
                onClick={() =>
                  void copyText(`Логин: ${student.login}\nКод: ${student.code}`).then((ok) =>
                    notify(
                      ok
                        ? 'Демо-доступ скопирован.'
                        : 'Копирование недоступно. Выделите логин и код вручную.',
                    ),
                  )
                }
              >
                Скопировать доступ
              </Button>
            </section>
          ))}
      </div>
      <div className="modal-actions">
        <Button variant="primary" onClick={onClose}>
          Готово
        </Button>
      </div>
    </Modal>
  );
}

export function StudentDetailPage() {
  const { id: studentId } = useParams();
  const { state, notify } = useStore();
  const [editing, setEditing] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [action, setAction] = useState<AccessAction | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const student = state.students.find((item) => item.id === studentId);
  if (!student)
    return (
      <div className="page organization-page">
        <PageHeader title="Ученик не найден" back={{ to: '/students', label: 'Все ученики' }} />
        <EmptyState title="Профиль недоступен" action={<ArrowLink to="/students">К ученикам</ArrowLink>} />
      </div>
    );
  const group = state.groups.find((item) => item.id === student.groupId);
  const works = ownWorks(state, student.id);
  return (
    <div className="page organization-page">
      <PageHeader
        title={student.name}
        description={`${group?.name || 'Без группы'} · ${numberWithWord(works.length, 'работа', 'работы', 'работ')}`}
        back={{ to: '/students', label: 'Все ученики' }}
        actions={
          <Button icon={<Pencil size={15} />} onClick={() => setEditing(true)}>
            Редактировать ученика
          </Button>
        }
      />
      <section className="panel org-profile">
        <div>
          <h2>Сведения об ученике</h2>
          <dl className="org-facts">
            <div>
              <dt>Группа</dt>
              <dd>
                {group ? (
                  <Link className="text-link" to={`/groups/${group.id}`}>
                    {group.name}
                  </Link>
                ) : (
                  'Без группы'
                )}
              </dd>
            </div>
            <div>
              <dt>Логин для демо</dt>
              <dd>{student.login}</dd>
            </div>
            <div>
              <dt>Код доступа</dt>
              <dd className="org-code-line">
                <code>{showCode ? student.code : '••••••••'}</code>
                <Button
                  variant="ghost"
                  aria-label={showCode ? 'Скрыть код' : 'Показать код'}
                  icon={showCode ? <EyeOff size={16} /> : <Eye size={16} />}
                  onClick={() => setShowCode(!showCode)}
                />
              </dd>
            </div>
            <div>
              <dt>Локальный доступ</dt>
              <dd>{student.revoked ? 'Отозван' : 'Разрешён'}</dd>
            </div>
          </dl>
        </div>
        <div className="org-profile-actions">
          <p className="muted">
            Все данные вымышлены. Логин и код демонстрируют сценарий входа в этом браузере.
          </p>
          <Button
            icon={<Copy size={15} />}
            onClick={() =>
              void copyText(`Логин: ${student.login}\nКод: ${student.code}`).then((ok) =>
                notify(
                  ok
                    ? 'Демо-доступ скопирован.'
                    : 'Не удалось скопировать. Покажите код и выделите его вручную.',
                ),
              )
            }
          >
            Скопировать доступ
          </Button>
          <Button
            icon={<KeyRound size={15} />}
            onClick={() => setAction({ kind: 'regenerate', studentIds: [student.id] })}
          >
            Выдать новый код
          </Button>
          {!student.revoked && (
            <Button
              variant="ghost"
              icon={<ShieldOff size={15} />}
              onClick={() => setAction({ kind: 'revoke', studentIds: [student.id] })}
            >
              Отозвать доступ
            </Button>
          )}
        </div>
      </section>
      <div className="org-section-title">
        <h2>Работы ученика</h2>
        <span className="org-caption">Индивидуальные и командные</span>
      </div>
      <RelatedWorks works={works} />
      {editing && <StudentDialog student={student} onClose={() => setEditing(false)} />}
      {action && <AccessDialog action={action} onClose={() => setAction(null)} onRegenerated={setCodes} />}
      {codes && <CredentialsDialog studentIds={codes} onClose={() => setCodes(null)} />}
    </div>
  );
}

function TeamsPage() {
  const { state } = useStore();
  const [query, setQuery] = useState('');
  const [groupId, setGroupId] = useState('');
  const [type, setType] = useState('');
  const [sort, setSort] = useState('new');
  const teams = activeWorks(state)
    .filter(
      (work) =>
        work.team &&
        (!type || work.type === type) &&
        (!groupId ||
          work.groupId === groupId ||
          work.authors.some((author) =>
            state.students.some((student) => student.id === author && student.groupId === groupId),
          )) &&
        normalized(
          `${work.title} ${work.authors.map((author) => state.students.find((student) => student.id === author)?.name || '').join(' ')}`,
        ).includes(normalized(query)),
    )
    .sort((a, b) =>
      sort === 'name' ? compareText(a.title, b.title) : b.updatedAt.localeCompare(a.updatedAt),
    );
  return (
    <div className="page organization-page">
      <PageHeader title="Команды" description="Участники, приглашения и обновления групповых работ." />
      <div className="toolbar org-toolbar">
        <SearchField
          value={query}
          onChange={setQuery}
          label="Поиск команд"
          placeholder="Поиск работы или участника…"
        />
        <GroupFilter value={groupId} onChange={setGroupId} />
        <TypeFilter value={type} onChange={setType} />
        <select aria-label="Сортировка команд" value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="new">Сначала новые</option>
          <option value="name">По названию</option>
        </select>
        <ResetFilters
          onClick={() => {
            setQuery('');
            setGroupId('');
            setType('');
            setSort('new');
          }}
        />
      </div>
      {teams.length ? (
        <Table label="Командные работы">
          <thead>
            <tr>
              <th scope="col">Групповая работа</th>
              <th scope="col">Участники</th>
              <th scope="col">Обновления</th>
              <th scope="col" className="org-secondary-column">
                Присоединение
              </th>
              <th scope="col">
                <span className="visually-hidden">Действия</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {teams.map((work) => (
              <tr key={work.id}>
                <td>
                  <Link className="org-name" to={`/teams/${work.id}`}>
                    {work.title}
                  </Link>
                  <span className="org-subline">
                    {typeLabels[work.type]} · {work.number}
                  </span>
                </td>
                <td>{work.authors.length}</td>
                <td>
                  {!work.updatesAllowed
                    ? 'Закрыты'
                    : work.updatePolicy === 'all'
                      ? 'Все участники'
                      : 'Только создатель'}
                </td>
                <td className="org-secondary-column">{work.joinAllowed ? 'Открыто' : 'Закрыто'}</td>
                <td>
                  <ArrowLink to={`/teams/${work.id}`}>Подробнее</ArrowLink>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <EmptyState
          title="Команды не найдены"
          description="Измените фильтры или попробуйте создать командную работу через форму ученика."
          action={<ArrowLink to="/submit/history-project">К форме ученика</ArrowLink>}
        />
      )}
    </div>
  );
}

export function TeamDetailPage() {
  const { id: workId } = useParams();
  const [params, setParams] = useSearchParams();
  const { state, mutate, notify } = useStore();
  const [selected, setSelected] = useState<string[]>([]);
  const [action, setAction] = useState<AccessAction | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const mode = params.get('state');
  const removing = mode === 'remove' ? params.getAll('member') : null;
  const { pageRef, returnSelectorRef } = useOwnerStateFocus(mode || '');
  const work = state.works.find((item) => item.id === workId && item.team && !item.deletedAt);
  if (!work)
    return (
      <div className="page organization-page" ref={pageRef}>
        <PageHeader title="Команда не найдена" back={{ to: '/teams', label: 'Все команды' }} />
        <EmptyState
          title="Групповая работа недоступна"
          description="Работа могла быть перемещена в корзину."
          action={<ArrowLink to="/teams">К командам</ArrowLink>}
        />
      </div>
    );
  const creatorId = work.authors[0];
  const members = work.authors.flatMap((author) => state.students.filter((student) => student.id === author));
  const currentSelection = selected.filter((studentId) => work.authors.includes(studentId));
  const removable = currentSelection.filter((studentId) => studentId !== creatorId);
  const removingMembers = members.filter((member) => removing?.includes(member.id));
  const assignment = state.assignments.find((item) => item.id === work.assignmentId);
  const invitation = localLink(
    `/submit/${work.assignmentId || 'history-project'}/join?work=${encodeURIComponent(work.id)}`,
  );
  function showState(nextState: 'join-closed' | 'remove', memberIds: string[] = []) {
    const next = new URLSearchParams(params);
    next.set('state', nextState);
    next.delete('member');
    memberIds.forEach((memberId) => next.append('member', memberId));
    setParams(next);
  }
  function closeState() {
    const next = new URLSearchParams(params);
    next.delete('state');
    next.delete('member');
    setParams(next, { replace: true });
  }
  function requestRemoval(memberIds: string[], selector: string) {
    returnSelectorRef.current = selector;
    showState('remove', memberIds);
  }
  function update(
    patch: Partial<Pick<Work, 'updatesAllowed' | 'joinAllowed' | 'updatePolicy'>>,
    message: string,
  ) {
    const success = mutate((draft) => {
      const target = draft.works.find((item) => item.id === workId && !item.deletedAt);
      if (!target) throw new Error('Работа больше не доступна.');
      Object.assign(target, patch);
      logEvent(draft, message, target.title, 'info', target.id);
    });
    if (success) notify(message);
    return success;
  }
  function removeMembers() {
    if (!removing?.length) return;
    const success = mutate((draft) => {
      const target = draft.works.find((item) => item.id === workId && !item.deletedAt);
      if (!target) throw new Error('Работа больше не доступна.');
      if (removing.includes(target.authors[0]))
        throw new Error('Создатель команды должен остаться участником.');
      target.authors = target.authors.filter((author) => !removing.includes(author));
      logEvent(draft, 'Состав команды изменён', target.title, 'info', target.id);
    });
    if (success) {
      notify('Участники удалены из этой команды. Их другие работы сохранены.');
      setSelected([]);
      returnSelectorRef.current = '[data-team-join]';
      closeState();
    }
  }
  if (mode === 'join-closed' && !work.joinAllowed)
    return (
      <div className="page organization-page org-state-page" ref={pageRef}>
        <PageHeader title="Присоединение закрыто" description={`${work.title} · ${work.number}`} />
        <Notice title="Новые участники не могут присоединиться">
          Приглашение в эту команду отключено. Состав команды, работы и личные данные доступа сохранены.
        </Notice>
        <div className="org-state-actions">
          <Button
            variant="primary"
            onClick={() => {
              if (update({ joinAllowed: true }, 'Присоединение к команде открыто.')) closeState();
            }}
          >
            Открыть присоединение
          </Button>
        </div>
      </div>
    );
  if (removing)
    return (
      <div className="page organization-page org-state-page" ref={pageRef}>
        <PageHeader title="Удаление участника" description={`${work.title} · ${work.number}`} />
        <section className="panel org-removal-panel" aria-labelledby="team-removal-title">
          <h2 id="team-removal-title">
            {removingMembers.length === 1
              ? `Удалить ${removingMembers[0].name}?`
              : `Удалить участников (${removingMembers.length})?`}
          </h2>
          <Notice tone="danger">
            Участники потеряют возможность обновлять эту работу. Их профили и остальные работы сохранятся.
            {removing.includes(creatorId) && ' Создателя команды удалить нельзя.'}
          </Notice>
          {removingMembers.length > 1 && (
            <ul className="org-confirm-list">
              {removingMembers.map((member) => (
                <li key={member.id}>{member.name}</li>
              ))}
            </ul>
          )}
          {!removingMembers.length && <p>Выбранные участники уже не входят в команду.</p>}
          <div className="org-state-actions">
            <Button onClick={closeState}>Отмена</Button>
            <Button
              variant="danger"
              disabled={!removingMembers.length || removing.includes(creatorId)}
              onClick={removeMembers}
            >
              Удалить участников ({removingMembers.length})
            </Button>
          </div>
        </section>
      </div>
    );
  return (
    <div className="page organization-page" ref={pageRef}>
      <PageHeader
        title={`${work.title} · команда`}
        description={`${work.number} · ${typeLabels[work.type]} · ${numberWithWord(members.length, 'участник', 'участника', 'участников')}`}
        back={{ to: '/teams', label: 'Все команды' }}
        actions={<ArrowLink to={`/work/${work.id}`}>Открыть работу</ArrowLink>}
      />
      <section className="panel org-team-settings">
        <div>
          <h2>Приглашение в команду</h2>
          <Field label="Ссылка на приглашение">
            <input readOnly value={invitation} onFocus={(event) => event.target.select()} />
          </Field>
          <div className="org-row-actions">
            <Button
              icon={<Copy size={15} />}
              onClick={() =>
                void copyText(invitation).then((ok) =>
                  notify(ok ? 'Приглашение скопировано.' : 'Выделите ссылку и скопируйте вручную.'),
                )
              }
            >
              Копировать приглашение
            </Button>
            <ArrowLink
              to={`/submit/${work.assignmentId || 'history-project'}/join?work=${encodeURIComponent(work.id)}`}
            >
              Открыть форму
            </ArrowLink>
          </div>
          <p className="helper">
            Приглашение показывает локальный сценарий. Состав команды не передаётся между устройствами.
          </p>
        </div>
        <div>
          <h2>Обновления и участники</h2>
          <Field label="Кто может обновлять работу">
            <select
              value={work.updatePolicy}
              onChange={(event) =>
                update(
                  { updatePolicy: event.target.value as 'all' | 'creator' },
                  'Правила обновления сохранены.',
                )
              }
            >
              <option value="all">Все участники</option>
              <option value="creator">Только создатель</option>
            </select>
          </Field>
          <label className="org-check-label">
            <input
              type="checkbox"
              checked={work.updatesAllowed}
              onChange={(event) =>
                update(
                  { updatesAllowed: event.target.checked },
                  event.target.checked ? 'Обновления работы открыты.' : 'Обновления работы закрыты.',
                )
              }
            />
            <span>Разрешить обновления</span>
          </label>
          <Button
            data-team-join
            onClick={() => {
              const allowed = !work.joinAllowed;
              if (
                update(
                  { joinAllowed: allowed },
                  allowed ? 'Присоединение к команде открыто.' : 'Присоединение к команде закрыто.',
                ) &&
                !allowed
              ) {
                returnSelectorRef.current = '[data-team-join]';
                showState('join-closed');
              }
            }}
          >
            {work.joinAllowed ? 'Закрыть присоединение' : 'Открыть присоединение'}
          </Button>
        </div>
      </section>
      {(!assignment ||
        assignment.status !== 'active' ||
        !assignment.joinAllowed ||
        assignment.mode === 'individual') && (
        <Notice tone="warning" title="Приём по заданию ограничен">
          Настройки команды сохранены, но форма присоединения закрыта параметрами задания.{' '}
          <Link className="text-link" to="/links">
            Открыть ссылки для сдачи
          </Link>
        </Notice>
      )}
      <Table label="Участники команды">
        <thead>
          <tr>
            <th scope="col" className="org-checkbox-cell">
              <SelectionCheckbox
                label="Выбрать всех участников"
                checked={members.length > 0 && currentSelection.length === members.length}
                partial={currentSelection.length > 0 && currentSelection.length < members.length}
                onChange={() =>
                  setSelected(
                    currentSelection.length === members.length ? [] : members.map((member) => member.id),
                  )
                }
              />
            </th>
            <th scope="col">Участник</th>
            <th scope="col">Группа</th>
            <th scope="col">Роль</th>
            <th scope="col">Демо-доступ</th>
            <th scope="col">
              <span className="visually-hidden">Действия</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <tr key={member.id}>
              <td>
                <SelectionCheckbox
                  label={`Выбрать ${member.name}`}
                  checked={currentSelection.includes(member.id)}
                  onChange={() =>
                    setSelected(
                      currentSelection.includes(member.id)
                        ? currentSelection.filter((item) => item !== member.id)
                        : [...currentSelection, member.id],
                    )
                  }
                />
              </td>
              <td>
                <Link className="org-name" to={`/students/${member.id}`}>
                  {member.name}
                </Link>
              </td>
              <td>{state.groups.find((group) => group.id === member.groupId)?.name || 'Без группы'}</td>
              <td>{member.id === creatorId ? 'Создатель' : 'Участник'}</td>
              <td>{member.revoked ? 'Отозван' : 'Разрешён'}</td>
              <td>
                <div className="org-row-actions">
                  <Button
                    variant="ghost"
                    aria-label={`Выдать новый код: ${member.name}`}
                    icon={<KeyRound size={15} />}
                    onClick={() => setAction({ kind: 'regenerate', studentIds: [member.id] })}
                  />
                  <Button
                    variant="ghost"
                    aria-label={`Отозвать доступ: ${member.name}`}
                    disabled={member.revoked}
                    icon={<ShieldOff size={15} />}
                    onClick={() => setAction({ kind: 'revoke', studentIds: [member.id] })}
                  />
                  {member.id !== creatorId && (
                    <Button
                      variant="ghost"
                      aria-label={`Удалить из команды: ${member.name}`}
                      data-team-remove={member.id}
                      icon={<Trash2 size={15} />}
                      onClick={() =>
                        requestRemoval([member.id], `[data-team-remove="${CSS.escape(member.id)}"]`)
                      }
                    />
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      {currentSelection.length > 0 && (
        <div className="org-selection-bar">
          <span>Выбрано: {currentSelection.length}</span>
          <Button
            icon={<KeyRound size={15} />}
            onClick={() => setAction({ kind: 'regenerate', studentIds: currentSelection })}
          >
            Выдать новый код
          </Button>
          <Button onClick={() => setAction({ kind: 'revoke', studentIds: currentSelection })}>
            Отозвать доступ
          </Button>
          <Button
            variant="danger"
            disabled={!removable.length}
            icon={<Trash2 size={15} />}
            data-team-remove="selected"
            onClick={() => requestRemoval(removable, '[data-team-remove="selected"]')}
          >
            Удалить участников ({removable.length})
          </Button>
          <Button variant="ghost" onClick={() => setSelected([])}>
            Снять выбор
          </Button>
        </div>
      )}
      <p className="org-caption">
        Создатель остаётся участником команды. Удаление из команды не меняет профиль и другие работы ученика.
      </p>
      {action && <AccessDialog action={action} onClose={() => setAction(null)} onRegenerated={setCodes} />}
      {codes && <CredentialsDialog studentIds={codes} onClose={() => setCodes(null)} />}
    </div>
  );
}

function ParticipantCommentForm({
  row,
  details = false,
  onClose,
}: {
  row: StatisticRow;
  details?: boolean;
  onClose: () => void;
}) {
  const { state, mutate, notify } = useStore();
  const [comment, setComment] = useState(row.comment);
  const work = state.works.find((item) => item.id === row.work.id && !item.deletedAt);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (
      mutate((draft) => {
        const target = draft.works.find((item) => item.id === row.work.id && !item.deletedAt);
        if (!target || !target.authors.includes(row.authorId))
          throw new Error('Участник больше не связан с этой работой.');
        const value = comment.trim();
        if (value) target.participantComments[row.authorId] = value;
        else delete target.participantComments[row.authorId];
        logEvent(
          draft,
          'Комментарий об участнике изменён',
          `${row.authorName} · ${target.title}`,
          'info',
          target.id,
        );
      })
    ) {
      notify(`Комментарий для ${row.authorName} сохранён.`);
      onClose();
    }
  }
  return (
    <form onSubmit={submit} className="org-form">
      {details ? (
        <dl className="org-facts org-facts-grid">
          <div>
            <dt>Задание</dt>
            <dd>{row.assignmentName}</dd>
          </div>
          <div>
            <dt>Работа</dt>
            <dd>
              <Link className="text-link" to={`/work/${row.work.id}`}>
                {row.work.number} · {row.work.title}
              </Link>
            </dd>
          </div>
          <div>
            <dt>Тип</dt>
            <dd>{typeLabels[row.work.type]}</dd>
          </div>
          <div>
            <dt>Команда</dt>
            <dd>
              {row.work.team
                ? row.work.authors
                    .map(
                      (authorId) =>
                        state.students.find((student) => student.id === authorId)?.name || 'Участник',
                    )
                    .join(', ')
                : 'Индивидуальная работа'}
            </dd>
          </div>
          <div>
            <dt>Первая сдача</dt>
            <dd>
              <time dateTime={row.work.createdAt}>
                {statisticDateTime.format(new Date(row.work.createdAt))}
              </time>
            </dd>
          </div>
          <div>
            <dt>Последнее обновление</dt>
            <dd>
              <time dateTime={row.work.updatedAt}>
                {statisticDateTime.format(new Date(row.work.updatedAt))}
              </time>
            </dd>
          </div>
          <div>
            <dt>Версия</dt>
            <dd>
              {row.version} · всего {row.work.versions.length}
              <br />
              Основная:{' '}
              {row.work.versions.find((version) => version.id === row.work.activeVersion)?.number || '—'}
            </dd>
          </div>
          <div>
            <dt>Решение</dt>
            <dd>
              <Status status={row.status} />
            </dd>
          </div>
        </dl>
      ) : (
        <p>
          <strong>
            {row.authorName} · {row.work.title}
          </strong>
          <br />
          <span className="muted">
            {row.work.number} · {row.groupName}
          </span>
        </p>
      )}
      <Field
        label="Комментарий владельца"
        hint={!details ? `Личная заметка об участнике ${row.authorName}. Ученикам она не видна.` : undefined}
      >
        <textarea
          autoFocus={!details}
          rows={details ? 1 : 5}
          className={details ? 'org-note-compact' : undefined}
          maxLength={8000}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          placeholder="Добавьте замечание или отметку для этого участника"
        />
      </Field>
      {details ? (
        <div className="org-state-actions">
          <Button type="submit" variant="primary" disabled={!work}>
            Сохранить комментарий
          </Button>
        </div>
      ) : (
        <div className="modal-actions org-comment-actions">
          <Button type="button" onClick={onClose}>
            Отмена
          </Button>
          <Button type="button" variant="ghost" disabled={!comment} onClick={() => setComment('')}>
            Очистить комментарий
          </Button>
          <Button type="submit" variant="primary" disabled={!work}>
            Сохранить комментарий
          </Button>
        </div>
      )}
    </form>
  );
}

function CommentDialog({ row, onClose }: { row: StatisticRow; onClose: () => void }) {
  return (
    <Modal title="Комментарий к работе" onClose={onClose}>
      <ParticipantCommentForm row={row} onClose={onClose} />
    </Modal>
  );
}

function StatisticSortHeader({
  label,
  sortKey,
  sort,
  onSort,
  className,
}: {
  label: string;
  sortKey: StatisticSortKey;
  sort: StatisticSort;
  onSort: (key: StatisticSortKey) => void;
  className?: string;
}) {
  const active = sort.key === sortKey;
  const Icon = active ? (sort.direction === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th
      scope="col"
      className={className}
      aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      <button
        className="org-sort-button"
        onClick={() => onSort(sortKey)}
        aria-label={`Сортировать: ${label}`}
      >
        <span>{label}</span>
        <Icon size={13} aria-hidden="true" />
      </button>
    </th>
  );
}

function StatisticsPage() {
  const { state, notify } = useStore();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [groupId, setGroupId] = useState('');
  const [assignmentId, setAssignmentId] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState<StatisticSort>({ key: 'date', direction: 'desc' });
  const [commentRow, setCommentRow] = useState<StatisticRow | null>(null);
  const allRows = getStatisticsRows(state);
  const detailsKey =
    params.has('work') || params.has('participant')
      ? `${params.get('work') || ''}:${params.get('participant') || ''}`
      : '';
  const detailsRow = allRows.find((row) => row.key === detailsKey);
  const { pageRef, returnSelectorRef } = useOwnerStateFocus(detailsKey);
  const rows = allRows
    .filter(
      (row) =>
        (!groupId || row.groupId === groupId) &&
        (!assignmentId || row.work.assignmentId === assignmentId) &&
        (!type || row.work.type === type) &&
        (!status || row.status === status) &&
        normalized(
          `${row.authorName} ${row.groupName} ${row.work.title} ${row.work.number} ${row.assignmentName} ${row.comment} ${row.work.comment}`,
        ).includes(normalized(query)),
    )
    .sort((a, b) => {
      const byColumn =
        sort.key === 'student'
          ? compareText(a.authorName, b.authorName)
          : sort.key === 'work'
            ? compareText(a.work.title, b.work.title)
            : sort.key === 'status'
              ? compareText(statusLabels[a.status], statusLabels[b.status])
              : sort.key === 'comment'
                ? compareText(a.comment, b.comment)
                : a.date.localeCompare(b.date);
      return (
        byColumn * (sort.direction === 'asc' ? 1 : -1) ||
        compareText(a.authorName, b.authorName) ||
        compareText(a.work.title, b.work.title) ||
        compareText(a.key, b.key)
      );
    });
  const uniqueWorks = [...new Map(rows.map((row) => [row.work.id, row])).values()];
  function openDetails(row: StatisticRow) {
    returnSelectorRef.current = `[data-stat-key="${CSS.escape(row.key)}"] .org-detail-button`;
    const next = new URLSearchParams(params);
    next.set('work', row.work.id);
    next.set('participant', row.authorId);
    setParams(next);
  }
  function closeDetails() {
    const next = new URLSearchParams(params);
    next.delete('work');
    next.delete('participant');
    setParams(next, { replace: true });
  }
  function sortBy(key: StatisticSortKey) {
    setSort((current) => ({
      key,
      direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
    }));
  }
  function exportCsv() {
    const header = [
      'Ученик',
      'Группа',
      'Задание',
      'Работа',
      'Номер',
      'Тип',
      'Дата сдачи',
      'Версия',
      'Решение',
      'Комментарий об участнике',
      'Общий комментарий к работе',
    ];
    const values = rows.map((row) => [
      row.authorName,
      row.groupName,
      row.assignmentName,
      row.work.title,
      row.work.number,
      typeLabels[row.work.type],
      row.date,
      row.version,
      statusLabels[row.status],
      row.comment,
      row.work.comment,
    ]);
    downloadText(
      'ARHIV-statistics.csv',
      '\uFEFF' + [header, ...values].map((line) => line.map(safeCsvCell).join(';')).join('\r\n'),
      'text/csv;charset=utf-8',
    );
    notify(`Выгружено строк: ${rows.length}. Фильтры учтены.`);
  }
  if (detailsKey)
    return (
      <div className="page organization-page org-state-page" ref={pageRef}>
        <PageHeader
          title="Сведения об участнике"
          description={
            detailsRow
              ? `${detailsRow.authorName} · ${detailsRow.groupName} · ${detailsRow.work.number}`
              : undefined
          }
        />
        {detailsRow ? (
          <section className="panel org-participant-panel" aria-label="Сведения и комментарий участника">
            <ParticipantCommentForm key={detailsRow.key} row={detailsRow} details onClose={closeDetails} />
          </section>
        ) : (
          <EmptyState
            title="Запись участника недоступна"
            description="Работа могла быть удалена или состав команды изменился. Остальные записи сохранены."
            action={<Button onClick={closeDetails}>К статистике</Button>}
          />
        )}
      </div>
    );
  return (
    <div className="page organization-page" ref={pageRef}>
      <PageHeader
        title="Статистика"
        description="Каждый участник команды отображается отдельно."
        actions={
          <Button icon={<Download size={16} />} onClick={exportCsv} disabled={!rows.length}>
            Экспорт CSV
          </Button>
        }
      />
      <div className="stats-grid org-stats">
        <div className="stat-card">
          <span>Работы</span>
          <strong>{uniqueWorks.length}</strong>
        </div>
        <div className="stat-card">
          <span>Ученики</span>
          <strong>{new Set(rows.map((row) => row.authorId)).size}</strong>
        </div>
        <div className="stat-card">
          <span>Одобрено</span>
          <strong>{uniqueWorks.filter((row) => row.status === 'ready').length}</strong>
        </div>
        <div className="stat-card">
          <span>На рассмотрении</span>
          <strong>{uniqueWorks.filter((row) => ['checking', 'pending'].includes(row.status)).length}</strong>
        </div>
      </div>
      <div className="toolbar org-toolbar">
        <SearchField
          value={query}
          onChange={setQuery}
          label="Поиск в статистике"
          placeholder="Имя, группа, работа, комментарий…"
        />
        <GroupFilter value={groupId} onChange={setGroupId} />
        <select
          aria-label="Фильтр по заданию"
          value={assignmentId}
          onChange={(event) => setAssignmentId(event.target.value)}
        >
          <option value="">Все задания</option>
          {state.assignments.map((assignment) => (
            <option key={assignment.id} value={assignment.id}>
              {assignment.title}
            </option>
          ))}
        </select>
        <TypeFilter value={type} onChange={setType} />
        <select
          aria-label="Фильтр по решению"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="">Все решения</option>
          {statuses.map((value) => (
            <option key={value} value={value}>
              {statusLabels[value]}
            </option>
          ))}
        </select>
        <select
          aria-label="Сортировка статистики"
          value={
            statisticSortOptions.find(
              (option) => option.key === sort.key && option.direction === sort.direction,
            )?.value
          }
          onChange={(event) => {
            const option = statisticSortOptions.find((item) => item.value === event.target.value);
            if (option) setSort({ key: option.key, direction: option.direction });
          }}
        >
          {statisticSortOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ResetFilters
          onClick={() => {
            setQuery('');
            setGroupId('');
            setAssignmentId('');
            setType('');
            setStatus('');
            setSort({ key: 'date', direction: 'desc' });
          }}
        />
      </div>
      {rows.length ? (
        <div className="org-statistics-table">
          <Table label="Статистика по участникам">
            <thead>
              <tr>
                <StatisticSortHeader label="Ученик / группа" sortKey="student" sort={sort} onSort={sortBy} />
                <StatisticSortHeader label="Работа" sortKey="work" sort={sort} onSort={sortBy} />
                <StatisticSortHeader
                  label="Сдача / версия"
                  sortKey="date"
                  sort={sort}
                  onSort={sortBy}
                  className="org-statistics-date"
                />
                <StatisticSortHeader label="Решение" sortKey="status" sort={sort} onSort={sortBy} />
                <StatisticSortHeader
                  label="Комментарий"
                  sortKey="comment"
                  sort={sort}
                  onSort={sortBy}
                  className="org-statistics-comment"
                />
                <th scope="col" className="org-statistics-actions">
                  <span className="visually-hidden">Действия</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.key}
                  data-stat-key={row.key}
                  className="org-statistics-row"
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest('a, button, input, select, textarea')) return;
                    openDetails(row);
                  }}
                >
                  <td>
                    <button
                      className="org-name org-detail-button"
                      onClick={() => openDetails(row)}
                      aria-label={`Сведения об участнике: ${row.authorName}, ${row.work.title}`}
                    >
                      {row.authorName}
                    </button>
                    <span className="org-subline">{row.groupName}</span>
                  </td>
                  <td>
                    <Link className="org-name" to={`/work/${row.work.id}`} title={row.work.title}>
                      {row.work.title}
                    </Link>
                    <span className="org-subline">
                      {row.work.number} · {typeLabels[row.work.type]}
                    </span>
                  </td>
                  <td className="org-statistics-date">
                    <time dateTime={row.date} className="org-date-full">
                      {formatDate(row.date)}
                    </time>
                    <time dateTime={row.date} className="org-date-compact">
                      {statisticShortDate.format(new Date(row.date))}
                    </time>
                    <span className="org-subline">Версия {row.version}</span>
                  </td>
                  <td>
                    <Status status={row.status} />
                  </td>
                  <td className="org-statistics-comment">
                    <button
                      className="org-comment-button"
                      title={row.comment || 'Добавить комментарий'}
                      onClick={() => setCommentRow(row)}
                    >
                      {row.comment || 'Добавить комментарий'}
                    </button>
                  </td>
                  <td className="org-statistics-actions">
                    <Button
                      variant="ghost"
                      onClick={() => openDetails(row)}
                      aria-label={`Подробнее: ${row.authorName}, ${row.work.title}`}
                    >
                      Подробнее
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      ) : (
        <EmptyState
          title="Нет записей по выбранным условиям"
          description="Измените фильтры или поисковый запрос."
        />
      )}
      <p className="org-caption">
        {numberWithWord(rows.length, 'строка', 'строки', 'строк')} ·{' '}
        {numberWithWord(uniqueWorks.length, 'работа', 'работы', 'работ')}. Сводка и экспорт учитывают
        выбранные фильтры.
      </p>
      <Notice title="Подробности и комментарии">
        Нажмите на строку или имя участника, чтобы посмотреть все поля, состав команды и изменить личную
        заметку владельца.
      </Notice>
      {commentRow && (
        <CommentDialog key={commentRow.key} row={commentRow} onClose={() => setCommentRow(null)} />
      )}
    </div>
  );
}

function TrashPage() {
  const { state, mutate, notify } = useStore();
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [sort, setSort] = useState('new');
  const [selected, setSelected] = useState<string[]>([]);
  const [confirming, setConfirming] = useState<string[] | null>(null);
  const [now, setNow] = useState(Date.now);
  const pendingCount = state.pendingDeletes.length;
  useEffect(() => {
    if (!pendingCount) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [pendingCount]);
  const trashed = state.works.filter((work) => work.deletedAt);
  const filtered = trashed
    .filter(
      (work) =>
        (!type || work.type === type) &&
        normalized(`${work.title} ${work.number}`).includes(normalized(query)),
    )
    .sort((a, b) =>
      sort === 'name' ? compareText(a.title, b.title) : (b.deletedAt || '').localeCompare(a.deletedAt || ''),
    );
  const pendingIds = new Set(state.pendingDeletes.flatMap((batch) => batch.workIds));
  const selectable = filtered.filter((work) => !pendingIds.has(work.id)).map((work) => work.id);
  const currentSelection = selected.filter((workId) => selectable.includes(workId));
  function restore(workIds: string[]) {
    const success = mutate((draft) => {
      const restored = draft.works.filter((work) => workIds.includes(work.id) && work.deletedAt);
      if (!restored.length) throw new Error('Выбранные работы уже недоступны.');
      for (const work of restored) work.deletedAt = null;
      draft.pendingDeletes = draft.pendingDeletes
        .map((batch) => ({ ...batch, workIds: batch.workIds.filter((workId) => !workIds.includes(workId)) }))
        .filter((batch) => batch.workIds.length > 0);
      logEvent(draft, 'Работы восстановлены из корзины', restored.map((work) => work.title).join(', '));
    });
    if (success) {
      setSelected((items) => items.filter((workId) => !workIds.includes(workId)));
      notify(`Восстановлено работ: ${workIds.length}.`);
    }
  }
  function cancelDeletion(batchId: string) {
    if (
      mutate((draft) => {
        const batch = draft.pendingDeletes.find((item) => item.id === batchId);
        if (!batch || batch.expiresAt <= Date.now()) throw new Error('Время отмены закончилось.');
        draft.pendingDeletes = draft.pendingDeletes.filter((item) => item.id !== batchId);
        logEvent(draft, 'Окончательное удаление отменено');
      })
    )
      notify('Удаление отменено. Работы остались в корзине.');
  }
  function scheduleDeletion() {
    if (!confirming) return;
    const batchId = id('delete');
    const start = Date.now();
    let count = 0;
    const success = mutate((draft) => {
      const alreadyPending = new Set(draft.pendingDeletes.flatMap((batch) => batch.workIds));
      const workIds = draft.works
        .filter((work) => confirming.includes(work.id) && work.deletedAt && !alreadyPending.has(work.id))
        .map((work) => work.id);
      if (!workIds.length) throw new Error('Нет доступных работ для удаления.');
      count = workIds.length;
      draft.pendingDeletes.push({ id: batchId, workIds, expiresAt: start + 10_000 });
      logEvent(
        draft,
        'Запланировано окончательное удаление',
        `Работ: ${workIds.length}. Можно отменить в течение 10 секунд.`,
        'warning',
      );
    });
    if (success) {
      setNow(start);
      setSelected([]);
      setConfirming(null);
      notify(
        `Запланировано удаление: ${count}. Есть 10 секунд для отмены.`,
        () => cancelDeletion(batchId),
        10_000,
      );
    }
  }
  const pendingBatches = state.pendingDeletes
    .map((batch) => ({ ...batch, works: trashed.filter((work) => batch.workIds.includes(work.id)) }))
    .filter((batch) => batch.works.length);
  return (
    <div className="page organization-page">
      <PageHeader
        title="Корзина"
        description="Удалённые работы можно восстановить или удалить окончательно."
      />
      <div className="toolbar org-toolbar">
        <SearchField
          value={query}
          onChange={setQuery}
          label="Поиск в корзине"
          placeholder="Поиск удалённой работы"
        />
        <TypeFilter value={type} onChange={setType} />
        <select
          aria-label="Сортировка корзины"
          value={sort}
          onChange={(event) => setSort(event.target.value)}
        >
          <option value="new">Сначала удалённые недавно</option>
          <option value="name">По названию</option>
        </select>
        <ResetFilters
          onClick={() => {
            setQuery('');
            setType('');
            setSort('new');
          }}
        />
      </div>
      {pendingBatches.map((batch) => (
        <section
          key={batch.id}
          className="panel org-pending-removal"
          aria-label="Ожидает окончательного удаления"
        >
          <div className="org-pending-heading">
            <h2>
              {numberWithWord(
                batch.works.length,
                'работа запланирована',
                'работы запланированы',
                'работ запланировано',
              )}{' '}
              к удалению
            </h2>
            <span className="org-countdown" aria-live="off">
              00:{String(Math.max(0, Math.ceil((batch.expiresAt - now) / 1000))).padStart(2, '0')}
            </span>
          </div>
          <p>
            До завершения таймера можно отменить действие. Отсчёт сохранится при переходе на другой экран.
          </p>
          <ul className="org-confirm-list">
            {batch.works.map((work) => (
              <li key={work.id}>{work.title}</li>
            ))}
          </ul>
          <Button disabled={now >= batch.expiresAt} onClick={() => cancelDeletion(batch.id)}>
            Отменить удаление
          </Button>
        </section>
      ))}
      {currentSelection.length > 0 && (
        <div className="org-selection-bar">
          <span>Выбрано: {currentSelection.length}</span>
          <Button variant="primary" icon={<RotateCcw size={15} />} onClick={() => restore(currentSelection)}>
            Восстановить выбранные
          </Button>
          <Button
            variant="danger"
            icon={<Trash2 size={15} />}
            onClick={() => setConfirming(currentSelection)}
          >
            Удалить выбранные
          </Button>
          <Button variant="ghost" onClick={() => setSelected([])}>
            Снять выбор
          </Button>
        </div>
      )}
      {filtered.length ? (
        <Table label="Удалённые работы">
          <thead>
            <tr>
              <th scope="col" className="org-checkbox-cell">
                <SelectionCheckbox
                  label="Выбрать все удалённые работы"
                  checked={selectable.length > 0 && currentSelection.length === selectable.length}
                  partial={currentSelection.length > 0 && currentSelection.length < selectable.length}
                  disabled={!selectable.length}
                  onChange={() =>
                    setSelected(currentSelection.length === selectable.length ? [] : selectable)
                  }
                />
              </th>
              <th scope="col">Работа</th>
              <th scope="col" className="org-secondary-column">
                Удалена
              </th>
              <th scope="col">Действия</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((work) => {
              const pending = state.pendingDeletes.find((batch) => batch.workIds.includes(work.id));
              return (
                <tr key={work.id}>
                  <td>
                    <SelectionCheckbox
                      label={`Выбрать работу ${work.title}`}
                      checked={currentSelection.includes(work.id)}
                      disabled={Boolean(pending)}
                      onChange={() =>
                        setSelected(
                          currentSelection.includes(work.id)
                            ? currentSelection.filter((item) => item !== work.id)
                            : [...currentSelection, work.id],
                        )
                      }
                    />
                  </td>
                  <td>
                    <div className="org-identity">
                      <span className="org-file-mark" aria-hidden="true">
                        {typeLabels[work.type]}
                      </span>
                      <div className="org-cell-text">
                        <strong className="org-name">{work.title}</strong>
                        <span className="org-subline">
                          {work.number}
                          {pending ? ' · ожидает удаления' : ''}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="org-secondary-column org-nowrap">{formatDate(work.deletedAt!)}</td>
                  <td>
                    <div className="org-row-actions">
                      <Button
                        onClick={() => restore([work.id])}
                        aria-label={`Восстановить работу ${work.title}`}
                      >
                        Восстановить
                      </Button>
                      {pending ? (
                        <Button
                          variant="ghost"
                          disabled={now >= pending.expiresAt}
                          onClick={() => cancelDeletion(pending.id)}
                          aria-label={`Отменить удаление работы ${work.title}`}
                        >
                          Отменить удаление
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          className="org-danger-text"
                          onClick={() => setConfirming([work.id])}
                          aria-label={`Удалить окончательно работу ${work.title}`}
                        >
                          Удалить
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      ) : (
        <EmptyState
          title={trashed.length ? 'Работы не найдены' : 'В корзине нет работ'}
          description={
            trashed.length
              ? 'Попробуйте изменить поисковый запрос или тип работы.'
              : 'Удалённые работы появятся здесь. Автоматическая очистка корзины не выполняется.'
          }
          action={<ArrowLink to="/library">К библиотеке</ArrowLink>}
        />
      )}
      {trashed.length > 0 && (
        <Notice tone="warning" title="Окончательное удаление">
          Удаляются только выбранные локальные записи после подтверждения и 10 секунд на отмену. Восстановить
          их можно будет лишь сбросом всей демоверсии.
        </Notice>
      )}
      {confirming && (
        <Confirm
          title={`Удалить ${numberWithWord(confirming.length, 'работу', 'работы', 'работ')} окончательно?`}
          description="Из этой демоверсии будут удалены выбранные работы и их версии. После подтверждения появится 10 секунд на отмену."
          confirm={`Удалить окончательно (${confirming.length})`}
          danger
          onConfirm={scheduleDeletion}
          onClose={() => setConfirming(null)}
        >
          <ul className="org-confirm-list">
            {trashed
              .filter((work) => confirming.includes(work.id))
              .map((work) => (
                <li key={work.id}>{work.title}</li>
              ))}
          </ul>
        </Confirm>
      )}
    </div>
  );
}

export function OrganizationPage({ section }: { section: Section }) {
  const pages: Record<Section, ReactNode> = {
    students: <StudentsPage />,
    groups: <GroupsPage />,
    teams: <TeamsPage />,
    statistics: <StatisticsPage />,
    trash: <TrashPage />,
  };
  return pages[section];
}
