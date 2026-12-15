import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Copy, ExternalLink, Maximize, QrCode, RefreshCw, Square, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  Confirm,
  EmptyState,
  Field,
  Modal,
  Notice,
  PageHeader,
  SearchField,
  Table,
} from '../components/ui';
import { copyText, localLink } from '../data/clipboard';
import { formatDate, id as createId, logEvent } from '../data/operations';
import type { DemoState, Work } from '../data/schema';
import { useStore } from '../data/store';
import './system.css';

type RuntimeRun = DemoState['runtime'][number];
type RuntimeSection = 'active' | 'history' | 'start' | 'session';
type StartScenario = 'success' | 'error' | 'resources';
const environmentLabels = { python: 'Web · Python', node: 'Web · Node.js' };
const runLabels = {
  running: 'Работает · демо',
  stopped: 'Остановлена',
  error: 'Ошибка запуска',
  idle: 'По бездействию',
};
const allowedWork = (work: Work | undefined) =>
  !!work &&
  !work.deletedAt &&
  work.type === 'application' &&
  work.trustedDemo &&
  work.status === 'ready' &&
  work.versions.some((v) => v.id === work.activeVersion && v.status === 'ready');

export function RuntimePage({ section = 'active' }: { section?: RuntimeSection }) {
  const { id } = useParams();
  return (
    <div className="page runtime-page">
      {section === 'active' ? (
        <RuntimeActive />
      ) : section === 'history' ? (
        <RuntimeHistory />
      ) : section === 'start' ? (
        <RuntimeStart key={id} workId={id || ''} />
      ) : (
        <RuntimeSession key={id} runId={id || ''} />
      )}
    </div>
  );
}

function RuntimeActive() {
  const { state } = useStore();
  const [qrRun, setQrRun] = useState<string | null>(null);
  const active = state.runtime.filter(
    (r) => r.status === 'running' && allowedWork(state.works.find((w) => w.id === r.workId)),
  );
  const demo = state.works.find((w) => allowedWork(w));
  const qr = active.find((r) => r.id === qrRun);
  return (
    <>
      <PageHeader
        title="Активные демонстрации"
        description="ARHIV Runtime — сценарий запуска приложений."
        actions={
          demo && (
            <Link className="button primary" to={'/runtime/start/' + demo.id}>
              Запустить демонстрацию
            </Link>
          )
        }
      />
      <Notice title="Демонстрационный режим">
        Показан пример временного запуска. Сервер и среда исполнения не создаются; загруженный код не
        выполняется.
      </Notice>
      {active.length ? (
        <section className="panel runtime-table-panel">
          <Table label="Активные демонстрации">
            <thead>
              <tr>
                <th>Работа</th>
                <th>Среда</th>
                <th>CPU / RAM · демо</th>
                <th>Состояние</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {active.map((run) => (
                <tr key={run.id}>
                  <td>
                    <Link className="table-text-button" to={'/runtime/session/' + run.id}>
                      {state.works.find((w) => w.id === run.workId)?.title || 'Учебный сайт'}
                    </Link>
                    <small>{state.works.find((w) => w.id === run.workId)?.number}</small>
                  </td>
                  <td>{environmentLabels[run.environment]}</td>
                  <td>12% / 340 МБ</td>
                  <td>
                    <span className="service-status">
                      <span aria-hidden="true" />
                      Работает · демо
                    </span>
                  </td>
                  <td>
                    <div className="table-actions">
                      <Link className="text-link" to={'/runtime/session/' + run.id}>
                        Открыть →
                      </Link>
                      <Button
                        variant="ghost"
                        aria-label="QR-код демонстрации"
                        onClick={() => setQrRun(run.id)}
                        icon={<QrCode size={18} />}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      ) : (
        <EmptyState
          title="Активных демонстраций нет"
          description="Запустите подготовленный пример, чтобы пройти сценарий подготовки, просмотра и остановки."
          action={
            demo ? (
              <Link className="button primary" to={'/runtime/start/' + demo.id}>
                Запустить учебный сайт
              </Link>
            ) : (
              <Link className="button secondary" to="/library">
                К библиотеке
              </Link>
            )
          }
        />
      )}
      <div className="actions">
        <Link className="button secondary" to="/library">
          К библиотеке
        </Link>
        <Link className="button secondary" to="/runtime/history">
          История запусков
        </Link>
      </div>
      {qr && <RuntimeQR run={qr} onClose={() => setQrRun(null)} />}
    </>
  );
}

function RuntimeStart({ workId }: { workId: string }) {
  const { state, mutate, notify } = useStore();
  const navigate = useNavigate();
  const work = state.works.find((w) => w.id === workId);
  const [environment, setEnvironment] = useState<'python' | 'node'>('python');
  const [scenario, setScenario] = useState<StartScenario>('success');
  const [stage, setStage] = useState<'form' | 'preparing' | 'resources'>('form');
  const [progress, setProgress] = useState(0);
  const existing = state.runtime.find((r) => r.workId === workId && r.status === 'running');
  useEffect(() => {
    if (stage !== 'preparing') return;
    const timers = [25, 50, 75, 100].map((value, i) => setTimeout(() => setProgress(value), (i + 1) * 260));
    timers.push(
      setTimeout(() => {
        const runId = createId('run');
        const ok = mutate((s) => {
          const freshWork = s.works.find((w) => w.id === workId);
          if (!allowedWork(freshWork)) throw new Error('Работа больше не доступна для демонстрации.');
          if (s.runtime.some((r) => r.workId === workId && r.status === 'running'))
            throw new Error('Для этой работы демонстрация уже запущена.');
          const now = Date.now();
          s.runtime.unshift({
            id: runId,
            workId,
            startedAt: now,
            lastActivityAt: now,
            endedAt: scenario === 'error' ? now : null,
            status: scenario === 'error' ? 'error' : 'running',
            environment,
            note:
              scenario === 'error'
                ? 'Демонстрационный сценарий: среда не подготовлена.'
                : 'Подготовленный пример. Код работы не запускался.',
          });
          s.runtime = s.runtime.slice(0, 200);
          logEvent(
            s,
            scenario === 'error' ? 'Ошибка запуска · демо' : 'Демонстрация запущена',
            'Локальная симуляция. Серверная среда не создавалась.',
            scenario === 'error' ? 'error' : 'info',
            workId,
          );
        });
        if (ok) navigate('/runtime/session/' + runId);
        else {
          setStage('form');
          setProgress(0);
        }
      }, 1350),
    );
    return () => timers.forEach(clearTimeout);
  }, [stage, workId, environment, scenario, mutate, navigate]);

  if (!allowedWork(work))
    return (
      <>
        <PageHeader
          title="Запуск недоступен"
          description="Файл хранится в архиве."
          back={{ to: '/runtime', label: 'Демонстрации' }}
        />
        <Notice title="Подходящей демонстрационной среды нет">
          Запуск доступен только для одобренного встроенного учебного веб-приложения. Загруженные файлы, игры
          и программы в этой версии не исполняются.
        </Notice>
        <div className="actions">
          <Link className="button primary" to="/library">
            К библиотеке
          </Link>
        </div>
      </>
    );
  if (existing && stage === 'form')
    return (
      <>
        <PageHeader
          title="Демонстрация уже запущена"
          description={work!.number + ' · ' + work!.title}
          back={{ to: '/runtime', label: 'Активные демонстрации' }}
        />
        <Notice title="Для одной работы открыт один сценарий">
          Можно продолжить просмотр или остановить демонстрацию.
        </Notice>
        <div className="actions">
          <Link className="button primary" to={'/runtime/session/' + existing.id}>
            Открыть демонстрацию
          </Link>
        </div>
      </>
    );
  if (stage === 'resources')
    return (
      <>
        <PageHeader
          title="Недостаточно ресурсов"
          description="Демонстрационный сценарий проверки ресурсов перед запуском."
          back={{ to: '/runtime', label: 'Активные демонстрации' }}
        />
        <Notice tone="danger" title="Не хватает оперативной памяти">
          Условно необходимо 512 МБ, доступно 240 МБ. Это выбранный пример ошибки, состояние вашего устройства
          не проверялось.
        </Notice>
        <div className="actions">
          <Button
            onClick={() => {
              setStage('form');
              setScenario('success');
            }}
          >
            Изменить сценарий
          </Button>
          <Link className="button secondary" to="/runtime">
            Активные демонстрации
          </Link>
        </div>
      </>
    );
  if (stage === 'preparing')
    return (
      <>
        <PageHeader
          title="Подготовка демонстрации"
          description="Показываем этапы подготовки на безопасном встроенном примере."
        />
        <section className="panel preparation-panel">
          <h2>Подготовка среды · демо</h2>
          <progress max={100} value={progress} aria-label="Демонстрационная подготовка среды" />
          <p className="helper">{progress}% · серверная среда не создаётся</p>
          <h2>Журнал запуска</h2>
          <ol className="runtime-log">
            <li>Выбрана одобренная демонстрационная работа</li>
            {progress >= 25 && <li>Показана проверка совместимости</li>}
            {progress >= 50 && <li>Показана подготовка временной среды</li>}
            {progress >= 75 && <li>Подготовлен встроенный экран учебного сайта</li>}
          </ol>
          <Button
            onClick={() => {
              setStage('form');
              setProgress(0);
              mutate((s) =>
                logEvent(
                  s,
                  'Подготовка демонстрации отменена',
                  'Локальная подготовка остановлена до создания демосессии.',
                  'info',
                  workId,
                ),
              );
              notify('Подготовка отменена.');
            }}
          >
            Отменить запуск
          </Button>
        </section>
      </>
    );
  const start = (event: FormEvent) => {
    event.preventDefault();
    if (scenario === 'resources') {
      setStage('resources');
      mutate((s) =>
        logEvent(
          s,
          'Недостаточно ресурсов · демо',
          'Выбран подготовленный пример ошибки. Ресурсы сервера не запрашивались.',
          'warning',
          workId,
        ),
      );
      return;
    }
    setProgress(0);
    setStage('preparing');
    mutate((s) =>
      logEvent(
        s,
        'Начата подготовка демонстрации',
        'Симуляция этапов для встроенного образца.',
        'info',
        workId,
      ),
    );
  };
  return (
    <>
      <PageHeader
        title="Запустить демонстрацию"
        description={work!.number + ' · ' + work!.title + ' · одобренная версия'}
        back={{ to: '/runtime', label: 'Активные демонстрации' }}
      />
      <form className="panel runtime-start-panel" onSubmit={start}>
        <Notice title="Совместимость подтверждена для примера">
          Поддерживается встроенный учебный веб-сайт. Настоящее приложение не запускается.
        </Notice>
        <div className="form-grid">
          <Field label="Среда исполнения">
            <select value={environment} onChange={(e) => setEnvironment(e.target.value as 'python' | 'node')}>
              <option value="python">Python web · демо</option>
              <option value="node">Node.js web · демо</option>
            </select>
          </Field>
          <Field label="Необходимые ресурсы">
            <input readOnly value="1 vCPU · 512 МБ RAM · 1 ГБ диска" />
          </Field>
        </div>
        <dl className="detail-list">
          <div>
            <dt>Доступно на сервере · пример</dt>
            <dd>2 vCPU · 1,8 ГБ RAM · 27,6 ГБ диска</dd>
          </div>
        </dl>
        <Field label="Автоматическая остановка">
          <input readOnly value="При бездействии: 15 минут" />
        </Field>
        <Notice title="Только временный сценарий">
          После остановки локальный просмотр закроется. Исходная работа и её версии остаются в библиотеке.
        </Notice>
        <Field
          label="Демонстрационный сценарий"
          hint="Выберите состояние интерфейса для проверки. Реальные ресурсы не расходуются."
        >
          <select value={scenario} onChange={(e) => setScenario(e.target.value as StartScenario)}>
            <option value="success">Успешный запуск</option>
            <option value="error">Ошибка запуска</option>
            <option value="resources">Недостаточно ресурсов</option>
          </select>
        </Field>
        <div className="actions">
          <Link className="button secondary" to="/runtime">
            Отмена
          </Link>
          <Button type="submit" variant="primary">
            Запустить демонстрацию
          </Button>
        </div>
      </form>
    </>
  );
}

function RuntimeSession({ runId }: { runId: string }) {
  const { state, mutate, notify } = useStore();
  const run = state.runtime.find((r) => r.id === runId);
  const work = state.works.find((w) => w.id === run?.workId);
  const [qr, setQr] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [logs, setLogs] = useState(false);
  const [stop, setStop] = useState(false);
  const running = run?.status === 'running' && allowedWork(work);
  useEffect(() => {
    if (!running) return;
    let lastSaved = 0;
    const activity = () => {
      const now = Date.now();
      if (now - lastSaved < 10000) return;
      lastSaved = now;
      mutate((s) => {
        const current = s.runtime.find((r) => r.id === runId);
        if (current?.status !== 'running') return;
        if (now - current.lastActivityAt >= 15 * 60 * 1000) {
          current.status = 'idle';
          current.endedAt = now;
          current.note = 'Остановлена после 15 минут бездействия';
          logEvent(
            s,
            'Демонстрация остановлена по бездействию',
            'Истёк локальный таймер. Повторное открытие не возобновляет завершённый запуск.',
            'info',
            current.workId,
          );
        } else current.lastActivityAt = now;
      });
    };
    activity();
    window.addEventListener('pointerdown', activity);
    window.addEventListener('keydown', activity);
    return () => {
      window.removeEventListener('pointerdown', activity);
      window.removeEventListener('keydown', activity);
    };
  }, [runId, running, mutate]);
  const stopRun = () => {
    mutate((s) => {
      const r = s.runtime.find((r) => r.id === runId);
      if (r?.status !== 'running') return;
      r.status = 'stopped';
      r.endedAt = Date.now();
      r.note = 'Демонстрация остановлена владельцем';
      logEvent(
        s,
        'Демонстрация остановлена',
        'Встроенный просмотр закрыт. Исходная работа сохранена.',
        'info',
        r.workId,
      );
    });
    setStop(false);
    setQr(false);
    setFullscreen(false);
    notify('Демонстрация остановлена.');
  };
  if (!run)
    return (
      <>
        <PageHeader
          title="Демонстрация недоступна"
          description="Запись не найдена или демонстрационные данные были сброшены."
        />
        <Link className="button primary" to="/runtime">
          Активные демонстрации
        </Link>
      </>
    );
  if (!running)
    return (
      <>
        <PageHeader
          title={run.status === 'error' ? 'Ошибка запуска' : 'Демонстрация завершена'}
          description={
            run.status === 'error'
              ? 'Не удалось подготовить приложение — выбранный демонстрационный сценарий.'
              : 'Локальный просмотр закрыт.'
          }
          back={{ to: '/runtime', label: 'Активные демонстрации' }}
        />
        <Notice
          tone={run.status === 'error' ? 'danger' : 'info'}
          title={run.status === 'error' ? 'Запуск не завершён' : 'Исходные файлы сохранены'}
        >
          {run.status === 'idle'
            ? 'Демонстрация автоматически остановлена после 15 минут бездействия.'
            : run.note}{' '}
          Никакая серверная среда не создавалась. QR этого запуска больше не открывает просмотр.
        </Notice>
        <div className="actions">
          {allowedWork(work) && (
            <Link className="button primary" to={'/runtime/start/' + work!.id}>
              {run.status === 'error' ? 'Попробовать снова' : 'Запустить заново'}
            </Link>
          )}
          <Button onClick={() => setLogs(true)}>Журнал запуска</Button>
          <Link className="button secondary" to="/runtime/history">
            История запусков
          </Link>
        </div>
        {logs && <RunLog run={run} onClose={() => setLogs(false)} />}
      </>
    );
  const publicUrl = localLink(
    '/view/' + encodeURIComponent(run.workId) + '?run=' + encodeURIComponent(run.id),
  );
  const controls = (
    <div className="runtime-controls">
      <a className="button primary" href={publicUrl} target="_blank" rel="noopener noreferrer">
        Открыть сайт <ExternalLink size={14} />
      </a>
      <Button aria-label="QR-код демонстрации" onClick={() => setQr(true)} icon={<QrCode size={18} />} />
      <Button onClick={() => setFullscreen(true)} icon={<Maximize size={15} />}>
        Полноэкранный режим
      </Button>
      <Button onClick={() => setLogs(true)}>Журнал запуска</Button>
      <Button variant="danger" onClick={() => setStop(true)} icon={<Square size={13} />}>
        Остановить
      </Button>
    </div>
  );
  return (
    <>
      <PageHeader
        title="Демонстрация веб-приложения"
        description={work!.title + ' · встроенный безопасный пример'}
        back={{ to: '/runtime', label: 'Активные демонстрации' }}
      />
      {controls}
      <div className="runtime-status-line">
        <span>CPU 12% · RAM 340/512 МБ · условные значения</span>
        <SessionClock run={run} />
      </div>
      <section className="panel runtime-window">
        <div className="runtime-address">
          Демонстрационный просмотр · {environmentLabels[run.environment]}
        </div>
        <SafeRuntimePreview />
      </section>
      <p className="helper">
        Это готовый экран, включённый в приложение. Файлы пользователей не запускаются.
      </p>
      {qr && <RuntimeQR run={run} onClose={() => setQr(false)} />}
      {logs && <RunLog run={run} onClose={() => setLogs(false)} />}
      {stop && (
        <Confirm
          title="Остановить демонстрацию?"
          description="Просмотр этого запуска и его QR станут недоступны. Исходная работа и версии останутся в библиотеке."
          confirm="Остановить"
          danger
          onClose={() => setStop(false)}
          onConfirm={stopRun}
        />
      )}
      {fullscreen && (
        <FullscreenPreview
          onClose={() => setFullscreen(false)}
          footer={
            <>
              <a className="button primary" href={publicUrl} target="_blank" rel="noopener noreferrer">
                Открыть сайт <ExternalLink size={14} />
              </a>
              <Button
                aria-label="QR-код демонстрации в полном экране"
                onClick={() => {
                  setFullscreen(false);
                  setQr(true);
                }}
                icon={<QrCode size={18} />}
              />
            </>
          }
        />
      )}
    </>
  );
}

function SafeRuntimePreview() {
  return (
    <div className="safe-runtime-preview">
      <h2>Учебный сайт</h2>
      <p>Демонстрация приложения</p>
      <div className="runtime-preview-tiles" aria-hidden="true">
        <div />
        <div />
      </div>
      <p className="runtime-preview-note">Встроенный пример ARHIV</p>
    </div>
  );
}

function FullscreenPreview({ onClose, footer }: { onClose: () => void; footer: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    const previous = document.activeElement as HTMLElement | null;
    if (dialog && !dialog.open) dialog.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialogRef}
      className="runtime-fullscreen"
      aria-label="Полноэкранный просмотр демонстрации"
      aria-modal="true"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const controls = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],[tabindex="0"]'),
        ).filter((control) => control.getClientRects().length > 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
    >
      <header>
        <div>
          <h2>Полноэкранный режим</h2>
          <p>Демонстрационный просмотр · Esc для выхода</p>
        </div>
        <Button
          variant="ghost"
          aria-label="Закрыть полноэкранный режим"
          onClick={onClose}
          icon={<X size={20} />}
        />
      </header>
      <SafeRuntimePreview />
      <footer>
        <Button onClick={onClose}>Выйти из полноэкранного режима</Button>
        <div className="actions">{footer}</div>
      </footer>
    </dialog>
  );
}

function SessionClock({ run }: { run: RuntimeRun }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.min(
    15 * 60,
    Math.max(0, Math.ceil((15 * 60 * 1000 - (now - run.lastActivityAt)) / 1000)),
  );
  return (
    <span>
      До остановки при бездействии:{' '}
      <time>
        {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
      </time>
    </span>
  );
}

function RuntimeQR({ run, onClose }: { run: RuntimeRun; onClose: () => void }) {
  const { notify } = useStore();
  const url = localLink('/view/' + encodeURIComponent(run.workId) + '?run=' + encodeURIComponent(run.id));
  return (
    <Modal title="QR-код" onClose={onClose} small>
      <div className="runtime-qr">
        <QRCodeSVG value={url} size={208} level="M" marginSize={4} title="Ссылка на локальную демонстрацию" />
      </div>
      <p className="helper">
        Запуск существует только в этом браузере. На другом устройстве этот QR покажет, что сессия недоступна.
        Синхронизации с сервером нет.
      </p>
      <div className="actions">
        <Button
          icon={<Copy size={15} />}
          onClick={async () =>
            notify(
              (await copyText(url))
                ? 'Ссылка скопирована.'
                : 'Копирование недоступно. Откройте ссылку кнопкой ниже.',
            )
          }
        >
          Копировать
        </Button>
        <a className="button primary" href={url} target="_blank" rel="noopener noreferrer">
          Открыть сайт
        </a>
      </div>
    </Modal>
  );
}

function RunLog({ run, onClose }: { run: RuntimeRun; onClose: () => void }) {
  return (
    <Modal title="Журнал запуска" onClose={onClose} wide>
      <p className="muted">
        {formatDate(run.startedAt, true)} · {environmentLabels[run.environment]}
      </p>
      <Notice title="Демонстрационный журнал">
        Этапы подготовлены для просмотра интерфейса. Контейнеры, серверы и пользовательские программы не
        запускались.
      </Notice>
      <ol className="runtime-log">
        <li>Выбрана одобренная версия учебного веб-приложения</li>
        <li>Показана проверка совместимости</li>
        <li>Показана подготовка временной среды</li>
        {run.status === 'error' ? (
          <li className="log-error">Пример ошибки: подготовка не завершена</li>
        ) : (
          <li>Открыт встроенный безопасный экран</li>
        )}
        {run.status === 'stopped' && <li>Сценарий остановлен владельцем</li>}
        {run.status === 'idle' && <li>Сценарий остановлен после 15 минут бездействия</li>}
      </ol>
      <p>{run.note}</p>
      <div className="modal-actions">
        <Button onClick={onClose}>Закрыть</Button>
      </div>
    </Modal>
  );
}

function RuntimeHistory() {
  const { state } = useStore();
  const [search, setSearch] = useState('');
  const [environment, setEnvironment] = useState('all');
  const [status, setStatus] = useState('all');
  const [selected, setSelected] = useState<string | null>(null);
  const runs = state.runtime
    .filter((run) => {
      const title = state.works.find((w) => w.id === run.workId)?.title || 'Удалённая работа';
      return (
        run.status !== 'running' &&
        title.toLocaleLowerCase('ru').includes(search.toLocaleLowerCase('ru')) &&
        (environment === 'all' || run.environment === environment) &&
        (status === 'all' || run.status === status)
      );
    })
    .sort((a, b) => b.startedAt - a.startedAt);
  const selectedRun = state.runtime.find((r) => r.id === selected);
  return (
    <>
      <PageHeader
        title="История запусков"
        description="Все завершённые и неудачные демонстрации."
        back={{ to: '/runtime', label: 'Активные демонстрации' }}
      />
      <div className="toolbar">
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder="Поиск работы…"
          label="Поиск по истории запусков"
        />
        <select
          aria-label="Среда демонстрации"
          value={environment}
          onChange={(e) => setEnvironment(e.target.value)}
        >
          <option value="all">Все среды</option>
          <option value="python">Python web</option>
          <option value="node">Node.js web</option>
        </select>
        <select
          aria-label="Результат демонстрации"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="all">Все результаты</option>
          <option value="stopped">Остановлена</option>
          <option value="idle">По бездействию</option>
          <option value="error">Ошибка запуска</option>
        </select>
        {(search || environment !== 'all' || status !== 'all') && (
          <Button
            variant="ghost"
            icon={<RefreshCw size={14} />}
            onClick={() => {
              setSearch('');
              setEnvironment('all');
              setStatus('all');
            }}
          >
            Сбросить
          </Button>
        )}
      </div>
      {runs.length ? (
        <section className="panel runtime-table-panel">
          <Table label="История демонстраций">
            <thead>
              <tr>
                <th>Работа / среда</th>
                <th>Старт</th>
                <th>Длительность</th>
                <th>Результат</th>
                <th>Журнал</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id}>
                  <td>
                    {state.works.find((w) => w.id === run.workId)?.title || 'Удалённая работа'}
                    <small>{environmentLabels[run.environment]}</small>
                  </td>
                  <td>{formatDate(run.startedAt)}</td>
                  <td>
                    {run.endedAt && run.status !== 'error'
                      ? Math.max(1, Math.round((run.endedAt - run.startedAt) / 60000)) + ' мин.'
                      : '—'}
                  </td>
                  <td>
                    <span className={run.status === 'error' ? 'log-error' : ''}>{runLabels[run.status]}</span>
                  </td>
                  <td>
                    <Button variant="ghost" onClick={() => setSelected(run.id)}>
                      Открыть журнал
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      ) : (
        <EmptyState
          title="Запуски не найдены"
          description="Измените фильтры или завершите демонстрацию, чтобы увидеть запись."
        />
      )}
      <p className="helper">История хранится локально и относится только к демонстрационным запускам.</p>
      {selectedRun && <RunLog run={selectedRun} onClose={() => setSelected(null)} />}
    </>
  );
}
