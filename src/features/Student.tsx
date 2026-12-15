import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, Copy, Download, Eye, EyeOff, LogOut } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, Field, FileDrop, Notice, PageHeader, Status } from '../components/ui';
import { copyText, localLink } from '../data/clipboard';
import {
  addVersion,
  classifyFile,
  createWork,
  downloadText,
  formatDate,
  id as makeId,
  logEvent,
} from '../data/operations';
import {
  type Assignment,
  type FileMeta,
  type Student,
  type Work,
  type WorkType,
  typeLabels,
  workTypes,
} from '../data/schema';
import { useStore } from '../data/store';
import './reception.css';

type DemoSession = { assignmentId: string; studentId: string; login: string; code: string };
type Outcome = 'new' | 'team' | 'join' | 'update';
const SESSION_KEY = 'arhiv-demo:student';
const testFile: FileMeta = {
  name: 'demo-project.zip',
  size: 1048576,
  type: 'application/zip',
  digest: 'd'.repeat(64),
};

function readSession(assignmentId: string): DemoSession | null {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    if (
      saved &&
      typeof saved === 'object' &&
      'assignmentId' in saved &&
      saved.assignmentId === assignmentId &&
      'studentId' in saved &&
      typeof saved.studentId === 'string' &&
      'login' in saved &&
      typeof saved.login === 'string' &&
      'code' in saved &&
      typeof saved.code === 'string'
    )
      return saved as DemoSession;
  } catch {
    /* Optional local demo session; a disabled browser store must not block the form. */
  }
  return null;
}

function createDemoStudent(name: string, groupId: string): Student {
  const token = crypto.randomUUID().slice(0, 8);
  const stem =
    name
      .trim()
      .split(/\s+/)[0]
      .toLocaleLowerCase('ru')
      .replace(/[^\p{L}\p{N}-]/gu, '')
      .slice(0, 24) || 'uchenik';
  return {
    id: makeId('student'),
    name: name.trim(),
    groupId,
    login: `demo-${stem}-${token}`,
    code: `DEMO-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    revoked: false,
  };
}

function StudentFrame({
  base,
  session,
  onLogout,
  children,
}: {
  base: string;
  session: DemoSession | null;
  onLogout: () => void;
  children: ReactNode;
}) {
  const { storageWarning } = useStore();
  return (
    <div className="student-layout">
      <header className="student-header">
        <Link className="student-brand" to={base} aria-label="ARHIV — к заданию">
          arhiv.
        </Link>
        <div className="student-header-actions">
          <span className="student-demo-label">Демонстрационная версия</span>
          {session && (
            <Button variant="ghost" onClick={onLogout} icon={<LogOut size={15} />}>
              Выйти
            </Button>
          )}
        </div>
      </header>
      <main id="main-content" className="student-main">
        <div className="student-card">
          {storageWarning && <Notice tone="warning">{storageWarning}</Notice>}
          {children}
        </div>
        <p className="student-footnote">Только вымышленные данные. Файлы не отправляются на сервер.</p>
      </main>
    </div>
  );
}

function StudentError({ title, children, base }: { title: string; children: ReactNode; base: string }) {
  return (
    <>
      <PageHeader title={title} />
      <Notice tone="danger">{children}</Notice>
      <div className="student-bottom-actions">
        <Link className="button secondary" to={base}>
          Вернуться к заданию
        </Link>
      </div>
    </>
  );
}

function StudentEntry({ assignment, base }: { assignment: Assignment; base: string }) {
  const canJoin = assignment.joinAllowed && assignment.mode !== 'individual';
  const anyAction = assignment.newAllowed || assignment.updatesAllowed || canJoin;
  return (
    <>
      <PageHeader
        title={assignment.title}
        description={
          assignment.description || 'Выберите нужное действие. Данные и результаты остаются в вашем браузере.'
        }
      />
      <div className="student-options">
        {assignment.newAllowed && (
          <Link className="student-option" to={`${base}/new`}>
            <span>
              <strong>Сдать новую работу</strong>
              <small>Первая сдача по этому заданию.</small>
            </span>
            <ArrowRight size={18} />
          </Link>
        )}
        {assignment.updatesAllowed && (
          <Link className="student-option" to={`${base}/update`}>
            <span>
              <strong>Обновить существующую работу</strong>
              <small>Загрузить исправления по своему логину и коду.</small>
            </span>
            <ArrowRight size={18} />
          </Link>
        )}
        {canJoin && (
          <Link className="student-option" to={`${base}/join`}>
            <span>
              <strong>Присоединиться к групповой работе</strong>
              <small>По приглашению создателя команды.</small>
            </span>
            <ArrowRight size={18} />
          </Link>
        )}
      </div>
      {!anyAction && (
        <Notice tone="warning" title="Приём по ссылке закрыт">
          Все действия временно отключены владельцем.
        </Notice>
      )}
      <Notice title="Демонстрационный режим">
        Используйте вымышленное имя и тестовый файл. Эта форма показывает работу будущего сервиса; настоящей
        авторизации и серверной проверки здесь нет.
      </Notice>
      <Link className="student-help-link" to={`${base}/help`}>
        Как восстановить доступ
      </Link>
    </>
  );
}

function StudentNew({
  assignment,
  base,
  onComplete,
}: {
  assignment: Assignment;
  base: string;
  onComplete: (session: DemoSession, workId: string, outcome: Outcome) => void;
}) {
  const { state, mutate } = useStore();
  const [name, setName] = useState('');
  const [groupId, setGroupId] = useState('');
  const [title, setTitle] = useState('');
  const [type, setType] = useState<WorkType>('site');
  const [team, setTeam] = useState(assignment.mode === 'team');
  const [file, setFile] = useState<FileMeta | null>(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  if (!assignment.newAllowed)
    return (
      <StudentError title="Новые работы не принимаются" base={base}>
        Владелец отключил первую сдачу. Обновления уже отправленных работ могут оставаться доступными.
      </StudentError>
    );

  function chooseFile(value: FileMeta | null) {
    setFile(value);
    if (value) setType(classifyFile(value.name));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (name.trim().length < 2) nextErrors.name = 'Укажите вымышленное ФИО, не короче двух символов.';
    if (!state.groups.some((group) => group.id === groupId)) nextErrors.group = 'Выберите учебную группу.';
    if (!title.trim()) nextErrors.title = 'Введите название работы.';
    if (!file) nextErrors.file = 'Прикрепите тестовый файл или используйте пример.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length || !file) return;
    setBusy(true);
    const student = createDemoStudent(name, groupId);
    timer.current = setTimeout(() => {
      let workId = '';
      let failure = '';
      const success = mutate((draft) => {
        try {
          const current = draft.assignments.find((item) => item.id === assignment.id);
          if (!current || current.status !== 'active' || !current.newAllowed)
            throw new Error('Приём новых работ по этой ссылке закрыт.');
          if ((team && current.mode === 'individual') || (!team && current.mode === 'team'))
            throw new Error('Формат сдачи изменён владельцем. Вернитесь к заданию.');
          if (!draft.groups.some((group) => group.id === groupId))
            throw new Error('Эта группа больше не доступна.');
          draft.students.push(student);
          workId = createWork(draft, {
            title,
            type,
            description: note.trim(),
            authors: [student.id],
            groupId,
            assignmentId: assignment.id,
            team,
            file,
            catalogId: current.catalogId,
          });
          draft.notifications.unshift({
            id: makeId('notice'),
            title: 'Получена новая тестовая работа',
            detail: title.trim(),
            date: new Date().toISOString(),
            read: false,
            level: 'info',
          });
          draft.notifications = draft.notifications.slice(0, 200);
        } catch (error) {
          failure = error instanceof Error ? error.message : 'Не удалось сохранить работу.';
          throw error;
        }
      });
      setBusy(false);
      if (success)
        onComplete(
          { assignmentId: assignment.id, studentId: student.id, login: student.login, code: student.code },
          workId,
          team ? 'team' : 'new',
        );
      else setErrors({ submit: failure || 'Не удалось сохранить работу. Попробуйте ещё раз.' });
    }, 750);
  }

  if (busy)
    return (
      <>
        <PageHeader
          title="Отправляем работу"
          description="Демонстрация сохранения сведений — файл никуда не передаётся."
        />
        <section className="student-upload-progress" role="status">
          <strong>{file?.name}</strong>
          <progress value={65} max={100} aria-label="Сохранение демонстрационной работы" />
          <p>Подготавливаем локальную запись…</p>
        </section>
        <Button
          onClick={() => {
            if (timer.current) clearTimeout(timer.current);
            setBusy(false);
          }}
        >
          Отменить
        </Button>
      </>
    );
  return (
    <>
      <PageHeader
        title={team ? 'Создать групповую работу' : 'Сдать новую работу'}
        description="Заполните данные и прикрепите тестовый файл."
        back={{ to: base, label: assignment.title }}
      />
      <form className="student-form" onSubmit={submit} noValidate>
        <div className="form-grid">
          <Field label="ФИО (вымышленное) *" error={errors.name}>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              placeholder="Например, Ученик Пример"
              autoComplete="off"
              required
              aria-invalid={Boolean(errors.name)}
            />
          </Field>
          <Field label="Учебная группа *" error={errors.group}>
            <select
              value={groupId}
              onChange={(event) => setGroupId(event.target.value)}
              required
              aria-invalid={Boolean(errors.group)}
            >
              <option value="">Выберите группу</option>
              {state.groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Название работы *" error={errors.title}>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={160}
            placeholder="Название учебного проекта"
            required
            aria-invalid={Boolean(errors.title)}
          />
        </Field>
        <div className="form-grid">
          <Field label="Тип работы">
            <select value={type} onChange={(event) => setType(event.target.value as WorkType)}>
              {workTypes
                .filter((item) => item !== 'link')
                .map((item) => (
                  <option key={item} value={item}>
                    {typeLabels[item]}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Формат сдачи">
            <select
              value={team ? 'team' : 'individual'}
              onChange={(event) => setTeam(event.target.value === 'team')}
              disabled={assignment.mode !== 'both'}
            >
              {assignment.mode !== 'team' && <option value="individual">Индивидуальная</option>}
              {assignment.mode !== 'individual' && <option value="team">Групповая</option>}
            </select>
          </Field>
        </div>
        <FileDrop value={file} onChange={chooseFile} />
        {errors.file && (
          <p role="alert" className="field-error">
            {errors.file}
          </p>
        )}
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setFile({ ...testFile });
            setType('site');
          }}
        >
          Использовать тестовый файл
        </Button>
        <Field label="Комментарий к работе">
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="Что важно знать о вашей работе"
          />
        </Field>
        {errors.submit && (
          <Notice tone="danger" title="Работа не отправлена">
            <span role="alert">{errors.submit}</span>
          </Notice>
        )}
        <Notice>
          Демонстрационный режим: сохраняются только сведения о файле. Работа появится во входящих с пометкой
          «Проверяется»; реальное сканирование не выполняется.
        </Notice>
        <div className="student-bottom-actions">
          <Link className="button secondary" to={base}>
            Отмена
          </Link>
          <Button type="submit" variant="primary">
            {team ? 'Создать групповую работу' : 'Отправить работу'}
          </Button>
        </div>
      </form>
    </>
  );
}

function StudentLogin({
  assignment,
  base,
  onLogin,
}: {
  assignment: Assignment;
  base: string;
  onLogin: (session: DemoSession) => void;
}) {
  const { state } = useStore();
  const [login, setLogin] = useState('');
  const [code, setCode] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    const student = state.students.find(
      (item) =>
        item.login.toLocaleLowerCase('ru') === login.trim().toLocaleLowerCase('ru') &&
        item.code === code.trim(),
    );
    if (!student) {
      setError('Проверьте логин и личный код. Для примера можно использовать демодоступ ниже.');
      return;
    }
    if (student.revoked) {
      setError('Доступ больше не действует. Владелец может выдать новый код.');
      return;
    }
    onLogin({ assignmentId: assignment.id, studentId: student.id, login: student.login, code: student.code });
  }
  return (
    <>
      <PageHeader
        title="Обновить работу"
        description="Введите свои демонстрационные логин и код."
        back={{ to: base, label: assignment.title }}
      />
      <form className="student-form" onSubmit={submit} noValidate>
        <Field label="Ваш логин">
          <input
            value={login}
            onChange={(event) => setLogin(event.target.value)}
            maxLength={100}
            placeholder="demo-1"
            autoComplete="off"
            aria-invalid={Boolean(error)}
          />
        </Field>
        <div className="student-credential-row">
          <Field label="Личный код доступа">
            <input
              type={visible ? 'text' : 'password'}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              maxLength={100}
              placeholder="Введите код"
              autoComplete="off"
              aria-invalid={Boolean(error)}
            />
          </Field>
          <Button
            type="button"
            variant="ghost"
            aria-label={visible ? 'Скрыть код' : 'Показать код'}
            onClick={() => setVisible((value) => !value)}
            icon={visible ? <EyeOff size={17} /> : <Eye size={17} />}
          />
        </div>
        {error && (
          <Notice tone="danger" title="Не удалось войти">
            <span role="alert">{error}</span>
          </Notice>
        )}
        <div className="student-bottom-actions">
          <Button type="submit" variant="primary">
            Продолжить
          </Button>
          <Link className="text-link" to={`${base}/help`}>
            Не помню код
          </Link>
        </div>
        <Notice title="Демодоступ">
          Логин: <strong>demo-1</strong>. Код: <strong>DEMO-2026</strong>. Это учебный пример, он не защищает
          реальные данные.
        </Notice>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setLogin('demo-1');
            setCode('DEMO-2026');
            setError('');
          }}
        >
          Заполнить демодоступ
        </Button>
      </form>
    </>
  );
}

function StudentUpdate({
  assignment,
  base,
  session,
  onComplete,
}: {
  assignment: Assignment;
  base: string;
  session: DemoSession;
  onComplete: (session: DemoSession, workId: string, outcome: Outcome) => void;
}) {
  const { state, mutate } = useStore();
  const [params] = useSearchParams();
  const owned = state.works.filter(
    (work) =>
      work.assignmentId === assignment.id && work.authors.includes(session.studentId) && !work.deletedAt,
  );
  const [selectedId, setSelectedId] = useState(params.get('work') || owned[0]?.id || '');
  const work = owned.find((item) => item.id === selectedId);
  const [file, setFile] = useState<FileMeta | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  if (!assignment.updatesAllowed)
    return (
      <StudentError title="Обновления закрыты" base={base}>
        Владелец отключил повторную сдачу по этому заданию. Уже принятые материалы сохраняются.
      </StudentError>
    );
  if (!owned.length)
    return (
      <>
        <PageHeader title="Ваши работы" />
        <EmptyState
          title="По этому заданию у вас пока нет работ"
          description="Здесь отображаются только записи текущего демонстрационного ученика."
          action={
            assignment.newAllowed ? (
              <Link className="button primary" to={`${base}/new`}>
                Сдать новую работу
              </Link>
            ) : (
              <Link className="button secondary" to={base}>
                К заданию
              </Link>
            )
          }
        />
      </>
    );
  if (!work)
    return (
      <StudentError title="Работа недоступна" base={base}>
        Вы можете обновлять только свои работы по этому заданию.
      </StudentError>
    );
  const mayUpdate =
    work.updatesAllowed &&
    (!work.team || work.updatePolicy === 'all' || work.authors[0] === session.studentId);

  function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!file) {
      setError('Выберите исправленный тестовый файл.');
      return;
    }
    if (!work) return;
    setBusy(true);
    timer.current = setTimeout(() => {
      let failure = '';
      const success = mutate((draft) => {
        try {
          const current = draft.students.find((student) => student.id === session.studentId);
          if (!current || current.revoked || current.code !== session.code)
            throw new Error('Доступ больше не действует. Войдите заново.');
          if (draft.settings.lowStorage)
            throw new Error(
              'Демонстрационный сценарий: недостаточно места. Повторите после отключения сценария в хранилище.',
            );
          addVersion(draft, work.id, session.studentId, file, note || 'Обновление тестовой работы');
          draft.notifications.unshift({
            id: makeId('notice'),
            title: 'Получена новая версия',
            detail: work.title,
            date: new Date().toISOString(),
            read: false,
            level: 'info',
          });
          draft.notifications = draft.notifications.slice(0, 200);
        } catch (problem) {
          failure = problem instanceof Error ? problem.message : 'Не удалось сохранить обновление.';
          throw problem;
        }
      });
      setBusy(false);
      if (success) onComplete(session, work.id, 'update');
      else setError(failure || 'Не удалось сохранить обновление.');
    }, 650);
  }

  return (
    <>
      <PageHeader
        title="Загрузить новую версию"
        description="Обновления относятся только к выбранной вашей работе."
        back={{ to: base, label: assignment.title }}
      />
      {owned.length > 1 && (
        <Field label="Ваша работа">
          <select
            value={selectedId}
            onChange={(event) => {
              setSelectedId(event.target.value);
              setFile(null);
              setNote('');
              setError('');
            }}
          >
            {owned.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Notice title={work.title}>
        {work.number} · {groupNameForStudent(state.groups, work.groupId)} · текущая версия{' '}
        {work.versions.find((version) => version.id === work.activeVersion)?.number || 1}
      </Notice>
      {!mayUpdate ? (
        <>
          <Notice
            tone="danger"
            title={work.updatesAllowed ? 'Обновляет только создатель команды' : 'Обновления закрыты'}
          >
            {work.updatesAllowed
              ? 'Для этой групповой работы владелец оставил право обновления создателю.'
              : 'Владелец временно запретил обновления этой работы.'}
          </Notice>
          <Link className="button secondary" to={base}>
            К заданию
          </Link>
        </>
      ) : (
        <form className="student-form" onSubmit={submit} noValidate>
          <FileDrop value={file} onChange={setFile} />
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              setFile({
                name: 'demo-project-v2.zip',
                size: 1258291,
                type: 'application/zip',
                digest: 'e'.repeat(64),
              })
            }
          >
            Использовать тестовое обновление
          </Button>
          <Field label="Что изменилось">
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="Кратко опишите исправления"
            />
          </Field>
          {error && (
            <Notice
              tone="danger"
              title={
                error.includes('уже был отправлен')
                  ? 'Этот файл уже был отправлен'
                  : 'Обновление не отправлено'
              }
            >
              <span role="alert">{error}</span>
            </Notice>
          )}
          <Notice title="Прежняя версия сохраняется">
            Новая версия станет основной после демонстрации проверки и решения владельца. Содержимое вашего
            файла не запускается.
          </Notice>
          {busy && (
            <div role="status" className="student-upload-progress">
              <progress aria-label="Сохранение новой версии" />
              <span>Сохраняем сведения в этом браузере…</span>
            </div>
          )}
          <div className="student-bottom-actions">
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? 'Сохраняем…' : 'Отправить обновление'}
            </Button>
            <Link className="button secondary" to={base}>
              Отмена
            </Link>
          </div>
        </form>
      )}
      <details className="student-own-history">
        <summary>Мои версии ({work.versions.length})</summary>
        <ul>
          {work.versions.map((version) => (
            <li key={version.id}>
              <div>
                <strong>Версия {version.number}</strong>
                <small>{formatDate(version.date)}</small>
                <p>{version.note}</p>
              </div>
              <Status status={version.status} />
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

function groupNameForStudent(groups: { id: string; name: string }[], id: string) {
  return groups.find((group) => group.id === id)?.name || 'Без группы';
}

function invitationWorkId(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    const query = url.hash.includes('?') ? url.hash.slice(url.hash.indexOf('?') + 1) : url.search;
    return new URLSearchParams(query).get('work') || '';
  } catch {
    return trimmed;
  }
}

function StudentJoin({
  assignment,
  base,
  session,
  onComplete,
}: {
  assignment: Assignment;
  base: string;
  session: DemoSession | null;
  onComplete: (session: DemoSession, workId: string, outcome: Outcome) => void;
}) {
  const { state, mutate } = useStore();
  const [params] = useSearchParams();
  const currentStudent = state.students.find((student) => student.id === session?.studentId);
  const [invitation, setInvitation] = useState(params.get('work') || '');
  const [name, setName] = useState(currentStudent?.name || '');
  const [groupId, setGroupId] = useState(currentStudent?.groupId || '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const targetId = invitationWorkId(invitation);
  const target = state.works.find(
    (work) =>
      (work.id === targetId || work.number === targetId) &&
      work.assignmentId === assignment.id &&
      work.team &&
      !work.deletedAt,
  );
  if (!assignment.joinAllowed || assignment.mode === 'individual')
    return (
      <StudentError title="Присоединение закрыто" base={base}>
        По этому заданию нельзя присоединяться к групповым работам.
      </StudentError>
    );
  if (target && !target.joinAllowed && params.get('work'))
    return (
      <StudentError title="Команда уже закрыта" base={base}>
        Присоединение к этой групповой работе отключено владельцем. Файлы команды сохраняются, новые участники
        сейчас не принимаются.
      </StudentError>
    );

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!target)
      nextErrors.invitation = 'Введите действующее приглашение на групповую работу по этому заданию.';
    if (target && !target.joinAllowed)
      nextErrors.invitation = 'Создатель или владелец закрыл присоединение к этой команде.';
    if (name.trim().length < 2) nextErrors.name = 'Укажите вымышленное ФИО.';
    if (!state.groups.some((group) => group.id === groupId)) nextErrors.group = 'Выберите группу.';
    if (target && session && target.authors.includes(session.studentId))
      nextErrors.invitation = 'Вы уже участник этой команды.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length || !target) return;
    const student = currentStudent || createDemoStudent(name, groupId);
    let failure = '';
    const success = mutate((draft) => {
      try {
        const currentAssignment = draft.assignments.find((item) => item.id === assignment.id);
        const currentWork = draft.works.find((item) => item.id === target.id && !item.deletedAt);
        if (
          !currentAssignment ||
          currentAssignment.status !== 'active' ||
          !currentAssignment.joinAllowed ||
          currentAssignment.mode === 'individual' ||
          !currentWork ||
          !currentWork.joinAllowed ||
          !currentWork.team
        )
          throw new Error('Присоединение к этой работе закрыто.');
        if (session) {
          const auth = draft.students.find((item) => item.id === session.studentId);
          if (!auth || auth.revoked || auth.code !== session.code)
            throw new Error('Доступ больше не действует. Войдите заново.');
        } else draft.students.push(student);
        if (currentWork.authors.includes(student.id)) throw new Error('Вы уже участник команды.');
        currentWork.authors.push(student.id);
        logEvent(
          draft,
          'К команде присоединился участник',
          `${student.name} · ${currentWork.title}`,
          'info',
          currentWork.id,
        );
      } catch (problem) {
        failure = problem instanceof Error ? problem.message : 'Не удалось присоединиться.';
        throw problem;
      }
    });
    if (success)
      onComplete(
        { assignmentId: assignment.id, studentId: student.id, login: student.login, code: student.code },
        target.id,
        'join',
      );
    else setErrors({ submit: failure || 'Не удалось присоединиться.' });
  }

  return (
    <>
      <PageHeader
        title="Присоединиться к работе"
        description="Введите приглашение и свои вымышленные данные."
        back={{ to: base, label: assignment.title }}
      />
      <form className="student-form" onSubmit={submit} noValidate>
        <Field label="Приглашение или номер работы *" error={errors.invitation}>
          <input
            value={invitation}
            onChange={(event) => setInvitation(event.target.value)}
            maxLength={2000}
            placeholder="Ссылка от создателя команды"
            autoComplete="off"
            aria-invalid={Boolean(errors.invitation)}
          />
        </Field>
        {target && (
          <Notice title={target.title}>
            {target.number} · {target.joinAllowed ? 'Присоединение открыто' : 'Присоединение закрыто'}
          </Notice>
        )}
        <Field label="ФИО (вымышленное) *" error={errors.name}>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={120}
            placeholder="Например, Ученик Пример"
            readOnly={Boolean(currentStudent)}
            aria-invalid={Boolean(errors.name)}
          />
        </Field>
        <Field label="Учебная группа *" error={errors.group}>
          <select
            value={groupId}
            onChange={(event) => setGroupId(event.target.value)}
            disabled={Boolean(currentStudent)}
            aria-invalid={Boolean(errors.group)}
          >
            <option value="">Выберите группу</option>
            {state.groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
        </Field>
        {currentStudent && (
          <p className="helper">
            Вы присоединяетесь под своим демонстрационным логином. Чтобы показать другого ученика, нажмите
            «Выйти» вверху.
          </p>
        )}
        <Notice title="Свои данные — одна общая работа">
          Каждый участник получает собственные логин и код. Новая копия групповой работы не создаётся.
        </Notice>
        {errors.submit && (
          <Notice tone="danger">
            <span role="alert">{errors.submit}</span>
          </Notice>
        )}
        <div className="student-bottom-actions">
          <Button type="submit" variant="primary">
            Присоединиться
          </Button>
          <Link className="button secondary" to={base}>
            Отмена
          </Link>
        </div>
      </form>
      <p className="helper">Для исходного демопримера используйте номер ARH-001042.</p>
    </>
  );
}

function StudentCredentials({
  session,
  base,
  work,
  outcome,
}: {
  session: DemoSession;
  base: string;
  work: Work;
  outcome: Outcome;
}) {
  const { state, notify } = useStore();
  const [visible, setVisible] = useState(false);
  const student = state.students.find((item) => item.id === session.studentId);
  const login = student?.login || session.login;
  const code = student?.code || session.code;
  const title =
    outcome === 'update'
      ? 'Новая версия получена'
      : outcome === 'join'
        ? 'Вы присоединились к команде'
        : outcome === 'team'
          ? 'Групповая работа создана'
          : 'Работа отправлена';
  const invitation = localLink(`${base}/join?work=${encodeURIComponent(work.id)}`);
  async function copy(value: string, label: string) {
    notify(
      (await copyText(value))
        ? `${label} скопирован${label === 'Данные' ? 'ы' : ''}.`
        : 'Браузер не разрешил копирование. Выделите текст и скопируйте вручную.',
    );
  }
  return (
    <>
      <span className="reception-success-icon" aria-hidden="true">
        <Check size={24} />
      </span>
      <PageHeader
        title={title}
        description={
          outcome === 'join'
            ? 'Общая работа одна, данные доступа у каждого свои.'
            : 'Сведения сохранены в этом браузере.'
        }
      />
      <Notice title={work.title}>
        {work.number} ·{' '}
        {outcome === 'join'
          ? 'Вы добавлены в состав команды.'
          : 'Работа появится у владельца во входящих. Настоящая проверка не выполнялась.'}
      </Notice>
      {outcome !== 'update' && (
        <>
          <div className="student-credential-row">
            <Field label="Ваш логин">
              <input value={login} readOnly onFocus={(event) => event.target.select()} />
            </Field>
            <Button
              variant="ghost"
              aria-label="Скопировать логин"
              onClick={() => void copy(login, 'Логин')}
              icon={<Copy size={17} />}
            />
          </div>
          <div className="student-credential-row">
            <Field label="Личный код">
              <input
                type={visible ? 'text' : 'password'}
                value={code}
                readOnly
                onFocus={(event) => event.target.select()}
              />
            </Field>
            <Button
              variant="ghost"
              aria-label={visible ? 'Скрыть личный код' : 'Показать личный код'}
              onClick={() => setVisible((value) => !value)}
              icon={visible ? <EyeOff size={17} /> : <Eye size={17} />}
            />
            <Button
              variant="ghost"
              aria-label="Скопировать личный код"
              onClick={() => void copy(code, 'Код')}
              icon={<Copy size={17} />}
            />
          </div>
          <div className="actions student-credential-actions">
            <Button
              icon={<Copy size={15} />}
              onClick={() => void copy(`Логин: ${login}\nКод: ${code}`, 'Данные')}
            >
              Скопировать данные
            </Button>
            <Button
              icon={<Download size={15} />}
              onClick={() =>
                downloadText(
                  'ARHIV-demo-access.txt',
                  `ARHIV — демонстрационные данные доступа\n\nЛогин: ${login}\nКод: ${code}\nЗадание: ${localLink(base)}\nРабота: ${work.number}\n\nЭто учебный пример. Данные хранятся только в вашем браузере и не являются реальными учётными данными.`,
                )
              }
            >
              Сохранить данные доступа
            </Button>
          </div>
          <Notice title="Не используйте здесь настоящие пароли">
            Данные доступа относятся только к этому демопримеру. После сброса демоданных они перестанут
            действовать.
          </Notice>
        </>
      )}
      {work.team && work.joinAllowed && (outcome === 'team' || outcome === 'join') && (
        <div className="student-team-invitation">
          <Field label="Приглашение в команду">
            <input value={invitation} readOnly onFocus={(event) => event.target.select()} />
          </Field>
          <Button icon={<Copy size={15} />} onClick={() => void copy(invitation, 'Адрес')}>
            Скопировать приглашение
          </Button>
          <p className="helper">
            Ссылка для показа сценария в этом браузере. Созданные локально команды не синхронизируются с
            другими устройствами.
          </p>
        </div>
      )}
      <div className="student-bottom-actions">
        <Link className="button primary" to={`${base}/update?work=${encodeURIComponent(work.id)}`}>
          К моей работе
        </Link>
        <Link className="button secondary" to={base}>
          К заданию
        </Link>
      </div>
    </>
  );
}

export function StudentPage() {
  const params = useParams();
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const linkId = params.linkId || '';
  const action = (params['*'] || '').replace(/\/$/, '');
  const base = `/submit/${linkId}`;
  const { state, notify } = useStore();
  const assignment = state.assignments.find((item) => item.id === linkId);
  const [session, setSession] = useState<DemoSession | null>(() => readSession(linkId));
  useEffect(() => {
    setSession(readSession(linkId));
  }, [linkId]);

  function saveSession(value: DemoSession) {
    setSession(value);
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
    } catch {
      notify('Демосессия сохранена только до обновления страницы. Скопируйте данные доступа.');
    }
  }
  function logout() {
    setSession(null);
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      /* Session still ends in this tab. */
    }
    navigate(base);
  }
  function complete(value: DemoSession, workId: string, outcome: Outcome) {
    saveSession(value);
    navigate(`${base}/success?work=${encodeURIComponent(workId)}&outcome=${outcome}`);
  }
  const currentStudent = state.students.find((student) => student.id === session?.studentId);
  const validSession =
    session &&
    session.assignmentId === linkId &&
    currentStudent &&
    !currentStudent.revoked &&
    currentStudent.code === session.code &&
    currentStudent.login === session.login
      ? session
      : null;
  let content: ReactNode;

  if (!assignment)
    content = (
      <>
        <PageHeader title="Ссылка не найдена" />
        <Notice tone="warning">
          В этом браузере нет такого задания. Проверьте адрес. Данные, созданные на другом устройстве, в
          локальную демонстрацию не переносятся.
        </Notice>
      </>
    );
  else if (assignment.status !== 'active')
    content = (
      <>
        <PageHeader title="Приём по ссылке закрыт" />
        <Notice
          tone="danger"
          title={assignment.status === 'revoked' ? 'Ссылка отозвана' : 'Приём временно отключён'}
        >
          Новые работы, обновления и присоединение к командам сейчас недоступны. Принятые ранее материалы
          сохранены.
        </Notice>
      </>
    );
  else if (action === '') content = <StudentEntry assignment={assignment} base={base} />;
  else if (action === 'new')
    content = <StudentNew assignment={assignment} base={base} onComplete={complete} />;
  else if (action === 'help')
    content = (
      <>
        <PageHeader title="Как восстановить доступ" back={{ to: base, label: 'К заданию' }} />
        <Notice title="Восстановление через владельца">
          В рабочем сервисе владелец сможет открыть обновления и выдать новый код. В этой демоверсии эти
          действия доступны в карточке работы, в разделе «Доступ».
        </Notice>
        <p>
          Если вы только знакомитесь с интерфейсом, используйте <strong>demo-1</strong> и{' '}
          <strong>DEMO-2026</strong>. После изменения или отзыва кода исходный пример может не действовать.
        </p>
        <Link className="button primary" to={`${base}/update`}>
          Вернуться ко входу
        </Link>
      </>
    );
  else if ((action === 'update' || action === 'join' || action === 'success') && session && !validSession)
    content = (
      <>
        <PageHeader title="Доступ больше не действует" />
        <Notice tone="danger">
          Демонстрационный доступ был отозван, код изменён или данные сброшены. Войдите заново с актуальными
          данными.
        </Notice>
        <div className="student-bottom-actions">
          <Button onClick={logout}>Завершить демосессию</Button>
          <Link className="text-link" to={`${base}/help`}>
            Как восстановить доступ
          </Link>
        </div>
      </>
    );
  else if (action === 'update')
    content = validSession ? (
      <StudentUpdate assignment={assignment} base={base} session={validSession} onComplete={complete} />
    ) : (
      <StudentLogin assignment={assignment} base={base} onLogin={saveSession} />
    );
  else if (action === 'join')
    content = (
      <StudentJoin assignment={assignment} base={base} session={validSession} onComplete={complete} />
    );
  else if (action === 'success') {
    const work = state.works.find(
      (item) =>
        item.id === query.get('work') &&
        item.assignmentId === linkId &&
        !item.deletedAt &&
        validSession &&
        item.authors.includes(validSession.studentId),
    );
    const requestedOutcome = query.get('outcome');
    const outcome: Outcome =
      requestedOutcome === 'team' || requestedOutcome === 'join' || requestedOutcome === 'update'
        ? requestedOutcome
        : 'new';
    content =
      validSession && work ? (
        <StudentCredentials session={validSession} base={base} work={work} outcome={outcome} />
      ) : (
        <StudentError title="Данные доступа недоступны" base={base}>
          Чтобы посмотреть свою работу, войдите с выданными демонстрационными логином и кодом.
        </StudentError>
      );
  } else
    content = (
      <>
        <PageHeader title="Страница не найдена" />
        <p>Такого шага нет в сценарии сдачи.</p>
        <Link className="button primary" to={base}>
          <ArrowLeft size={15} />К заданию
        </Link>
      </>
    );
  return (
    <StudentFrame base={base} session={session} onLogout={logout}>
      {content}
    </StudentFrame>
  );
}
