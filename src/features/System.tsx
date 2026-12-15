import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check, CheckCheck, CircleHelp, Eye, EyeOff, RefreshCw, ShieldCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Confirm, EmptyState, Field, Modal, Notice, PageHeader, Table } from '../components/ui';
import { formatDateTime, logEvent, notifyEvent } from '../data/operations';
import { useStore } from '../data/store';
import './system.css';

type SystemSection =
  'monitor' | 'storage' | 'integrations' | 'notifications' | 'settings' | 'sessions' | '2fa' | 'telegram';
const systemServices = ['Backend', 'Frontend', 'SQLite', 'Caddy', 'Фоновые обработчики', 'GitHub Actions'];
const cpuHistory = [
  10, 9, 10, 11, 12, 14, 11, 9, 10, 12, 18, 19, 27, 24, 21, 17, 15, 16, 15, 14, 16, 18, 16, 18,
];
const ramHistory = [
  34, 36, 36, 37, 39, 39, 39, 40, 40, 42, 42, 41, 42, 44, 44, 43, 42, 42, 41, 42, 42, 41, 42, 42,
];

export function SystemPage({ section }: { section: SystemSection }) {
  const views: Record<SystemSection, React.ReactNode> = {
    monitor: <MonitorPage />,
    storage: <StoragePage />,
    integrations: <IntegrationsPage />,
    notifications: <NotificationsPage />,
    settings: <SettingsPage />,
    sessions: <SessionsPage />,
    '2fa': <TwoFactorPage />,
    telegram: <TelegramPage />,
  };
  return <div className="page system-page">{views[section]}</div>;
}

function Metric({
  label,
  compactLabel,
  value,
  detail,
  percent,
  warning = false,
}: {
  label: string;
  compactLabel: string;
  value: string;
  detail: ReactNode;
  percent: number;
  warning?: boolean;
}) {
  return (
    <div className={'stat-card metric-card' + (warning ? ' metric-warning' : '')}>
      <span className="muted metric-label">{label}</span>
      <div className="metric-value">
        <span className="metric-compact-label">{compactLabel} · </span>
        <strong>{value}</strong>
      </div>
      <small className="metric-detail">{detail}</small>
      <div className="metric-track" aria-hidden="true">
        <span style={{ width: percent + '%' }} />
      </div>
    </div>
  );
}

function HistoryChart({ title, data, color }: { title: string; data: number[]; color: string }) {
  return (
    <section className="panel history-panel" aria-label={title + ', демонстрационные значения'}>
      <h2>{title}</h2>
      <p className="helper">За последние 24 часа · пример</p>
      <div
        className="history-plot"
        role="img"
        aria-label={
          title + ': от ' + Math.min(...data) + ' до ' + Math.max(...data) + ' процентов. Условные данные.'
        }
      >
        <div className="history-scale" aria-hidden="true">
          <span>100%</span>
          <span>50%</span>
          <span>0%</span>
        </div>
        <div className="history-bars" aria-hidden="true">
          {data.map((n, i) => (
            <span key={i} style={{ height: Math.max(n, 5) + '%', backgroundColor: color }} />
          ))}
        </div>
      </div>
      <div className="history-times" aria-hidden="true">
        <span>00:00</span>
        <span>06:00</span>
        <span>12:00</span>
        <span>18:00</span>
        <span>23:00</span>
      </div>
    </section>
  );
}

function MonitorPage() {
  const { state, mutate, notify } = useStore();
  const [snapshot, setSnapshot] = useState(0);
  const values = [
    { cpu: 18, ram: 42, network: 12 },
    { cpu: 24, ram: 45, network: 16 },
    { cpu: 14, ram: 40, network: 9 },
  ];
  const metrics = values[snapshot];
  const refresh = () => {
    setSnapshot((n) => (n + 1) % values.length);
    mutate((s) =>
      logEvent(
        s,
        'Обновлён пример системных показателей',
        'Выбран следующий подготовленный снимок. Реальные ресурсы не запрашивались.',
      ),
    );
    notify('Показан следующий демонстрационный снимок.');
  };
  return (
    <>
      <PageHeader
        title="Мониторинг"
        description="Показатели сервера, хранилища и фоновых задач."
        actions={
          <Button icon={<RefreshCw size={15} />} onClick={refresh}>
            Обновить
          </Button>
        }
      />
      <p className="demo-caption">
        <span className="demo-caption-dot" aria-hidden="true" />
        Демонстрационные показатели. Они не отражают состояние вашего устройства или сервера.
      </p>
      <div className="stats-grid monitor-metrics">
        <Metric
          label="Процессор"
          compactLabel="CPU"
          value={metrics.cpu + '%'}
          detail="4 vCPU · условная нагрузка"
          percent={metrics.cpu}
        />
        <Metric
          label="Оперативная память"
          compactLabel="RAM"
          value={metrics.ram + '%'}
          detail={((metrics.ram * 4) / 100).toFixed(1) + ' из 4 ГБ'}
          percent={metrics.ram}
        />
        <Metric
          label="Хранилище"
          compactLabel="Диск"
          value={state.settings.lowStorage ? '92%' : '31%'}
          detail={state.settings.lowStorage ? '36,8 из 40 ГБ' : '12,4 из 40 ГБ'}
          percent={state.settings.lowStorage ? 92 : 31}
          warning={state.settings.lowStorage}
        />
        <Metric
          label="Сеть"
          compactLabel="Сеть"
          value={metrics.network + ' Мбит/с'}
          detail={
            <>
              Исходящий · до <span className="metric-unit">100 Мбит/с</span>
            </>
          }
          percent={metrics.network}
        />
      </div>
      <div className="system-columns monitor-history">
        <HistoryChart
          title="История нагрузки CPU"
          data={cpuHistory.map((n) => Math.min(n + snapshot * 3, 100))}
          color="var(--green, #245b43)"
        />
        <HistoryChart
          title="История нагрузки RAM"
          data={ramHistory.map((n) => Math.min(n + snapshot * 2, 100))}
          color="#7B9C86"
        />
      </div>
      <div className="system-columns monitor-details">
        <section className="panel services-panel">
          <h2>Сервисы</h2>
          <Table label="Сервисы">
            <thead>
              <tr>
                <th>Сервис</th>
                <th>Состояние</th>
              </tr>
            </thead>
            <tbody>
              {systemServices.map((name) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td>
                    <span className="service-status">
                      <span aria-hidden="true" />
                      Работает · демо
                    </span>
                  </td>
                </tr>
              ))}
              <tr>
                <td>GigaChat API</td>
                <td>
                  <span className="muted">Не подключён</span>
                </td>
              </tr>
            </tbody>
          </Table>
        </section>
        <section className="panel background-panel">
          <h2>Фоновые задачи</h2>
          <dl className="detail-list">
            <div>
              <dt>Очередь обработки</dt>
              <dd>
                {state.works.filter((w) => !w.deletedAt && w.status === 'checking').length} на проверке ·
                симуляция
              </dd>
            </div>
            <div>
              <dt>В карантине</dt>
              <dd>{state.works.filter((w) => !w.deletedAt && w.status === 'blocked').length} работ</dd>
            </div>
            <div>
              <dt>Активные демонстрации</dt>
              <dd>{state.runtime.filter((r) => r.status === 'running').length} локальных сценариев</dd>
            </div>
            <div>
              <dt>Время работы сервера</dt>
              <dd>12 дней 8 часов · пример</dd>
            </div>
          </dl>
          <div className="actions">
            <Link className="button secondary" to="/security/events">
              Журнал событий
            </Link>
            <Link className="button secondary" to="/system/storage">
              Хранилище
            </Link>
          </div>
        </section>
      </div>
      {state.settings.lowStorage && (
        <Notice tone="danger" title="Внимание: свободно менее 10%">
          Включён сценарий нехватки места. Новые загрузки в демо приостановлены.{' '}
          <Link to="/system/storage">Открыть хранилище</Link>
        </Notice>
      )}
    </>
  );
}

function StoragePage() {
  const { state, mutate, notify } = useStore();
  const low = state.settings.lowStorage;
  const items = [
    { name: 'Оригиналы работ', value: low ? 32.2 : 7.8, className: 'storage-originals', to: '/library' },
    { name: 'Предыдущие версии', value: 2.4, className: 'storage-versions', to: '/work/history/versions' },
    { name: 'Карантин', value: 0.6, className: 'storage-quarantine', to: '/security/quarantine' },
    { name: 'Корзина', value: 1.0, className: 'storage-trash', to: '/trash' },
    { name: 'Временные среды демонстраций', value: 0.6, className: 'storage-runtime', to: '/runtime' },
  ];
  const toggle = (checked: boolean) => {
    mutate((s) => {
      s.settings.lowStorage = checked;
      logEvent(
        s,
        checked ? 'Включён сценарий нехватки места' : 'Сценарий нехватки места выключен',
        'Условное хранилище. Реальные файлы не удалялись.',
        checked ? 'warning' : 'info',
      );
      notifyEvent(
        s,
        checked ? 'notifyResources' : 'notifyRecovery',
        checked ? 'Мало места на сервере' : 'Место для загрузок снова доступно',
        checked
          ? 'Демо: свободно менее 10%. Новые загрузки приостановлены; существующие работы сохранены.'
          : 'Демо: сценарий нехватки места выключен. Можно снова добавлять работы.',
        checked ? 'warning' : 'info',
      );
    });
    notify(
      checked
        ? 'Демо: новые загрузки приостановлены.'
        : 'Сценарий выключен. Добавление работ снова доступно.',
    );
  };
  return (
    <>
      <PageHeader
        title="Хранилище"
        description="Место на сервере. Технические ограничения контролирует система."
      />
      <section className="panel storage-panel">
        <h2>Занято {low ? '36,8' : '12,4'} ГБ из 40 ГБ</h2>
        <p className="muted">Свободно {low ? '3,2' : '27,6'} ГБ · демонстрационный пример</p>
        <div
          className="storage-bar"
          role="img"
          aria-label={'Демонстрационное хранилище заполнено на ' + (low ? 92 : 31) + ' процент'}
        >
          {items.map((item) => (
            <span
              key={item.name}
              className={item.className}
              style={{ width: (item.value / 40) * 100 + '%' }}
            />
          ))}
        </div>
        <ul className="storage-list">
          {items.map((item) => (
            <li key={item.name}>
              <Link to={item.to}>
                <span className={'storage-key ' + item.className} aria-hidden="true" />
                {item.name}
              </Link>
              <span>{item.value.toFixed(1).replace('.', ',')} ГБ</span>
            </li>
          ))}
        </ul>
        <Notice title="Автоматического удаления нет">
          Работы, версии и содержимое корзины сохраняются до ручного удаления.
        </Notice>
      </section>
      <section className="panel demo-controls-panel">
        <h2>Демонстрационный сценарий</h2>
        <label className="check-label">
          <input type="checkbox" checked={low} onChange={(e) => toggle(e.target.checked)} />
          <span>Недостаточно места для новых работ</span>
        </label>
        <p className="helper">
          Переключатель воспроизводит отказ в загрузке. Числа условные: содержимое выбранных файлов не
          сохраняется и место на сервере не расходуется.
        </p>
        {low && (
          <Notice tone="danger" title="Загрузки приостановлены">
            Выключите сценарий, чтобы продолжить добавление. Существующие демонстрационные работы останутся на
            месте.
            <div className="actions">
              <Link className="button secondary" to="/trash">
                Открыть корзину
              </Link>
              <Link className="button secondary" to="/security/quarantine">
                К карантину
              </Link>
            </div>
          </Notice>
        )}
      </section>
    </>
  );
}

export function StorageErrorPage({ onReturn }: { onReturn?: () => void } = {}) {
  return (
    <div className="page system-page">
      <PageHeader title="Недостаточно места" description="Новая загрузка не принята." />
      <Notice tone="danger" title="Свободное место заканчивается">
        Включён демонстрационный сценарий нехватки места. Существующие работы не удаляются автоматически. Для
        продолжения выключите сценарий в хранилище.
      </Notice>
      <div className="actions">
        <Link className="button secondary" to="/trash">
          Открыть корзину
        </Link>
        <Link className="button secondary" to="/system/storage">
          К хранилищу
        </Link>
        {onReturn && <Button onClick={onReturn}>Вернуться к параметрам</Button>}
      </div>
    </div>
  );
}

const integrations = [
  { name: 'GitHub Actions', detail: 'Доверенный сценарий проверки', connected: true },
  { name: 'ClamAV', detail: 'Проверка вредоносного содержимого', connected: true },
  { name: 'Semgrep', detail: 'Анализ исходного кода', connected: true },
  { name: 'GigaChat API', detail: 'Необязательный дополнительный анализ', connected: false },
];

function IntegrationsPage() {
  const { state, mutate, notify } = useStore();
  const [checking, setChecking] = useState('');
  const [result, setResult] = useState('');
  const [modal, setModal] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connected = state.settings.gigaChat;
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const check = (name: string) => {
    setChecking(name);
    setResult('');
    timer.current = setTimeout(() => {
      setChecking('');
      setResult(name);
      mutate((s) =>
        logEvent(
          s,
          'Проверка интеграции · ' + name,
          'Симуляция завершена. Сетевые запросы и сканирование не выполнялись.',
        ),
      );
      notify('Пример проверки ' + name + ' завершён.');
    }, 650);
  };
  return (
    <>
      <PageHeader
        title="Интеграции"
        description="Подключения к системе и инструменты проверки и уведомлений."
      />
      <Notice title="Демонстрационный режим">
        Внешние службы не подключены. Проверки ниже показывают подготовленные результаты без отправки файлов и
        запросов к API.
      </Notice>
      <section className="panel integrations-panel">
        <ul className="integration-list">
          {integrations.map((item) => {
            const enabled = item.connected || connected;
            return (
              <li key={item.name}>
                <div>
                  <h2>{item.name}</h2>
                  <p className="helper">{item.detail}</p>
                </div>
                <span className={enabled ? 'service-status' : 'muted'}>
                  {enabled ? 'Подключено · демо' : 'Не подключён'}
                </span>
                <Button
                  disabled={!!checking}
                  onClick={() => (enabled ? check(item.name) : setModal(true))}
                  icon={checking === item.name ? <RefreshCw size={14} className="spin" /> : undefined}
                >
                  {checking === item.name ? 'Проверяем…' : enabled ? 'Проверить' : 'Подключить'}
                </Button>
              </li>
            );
          })}
          <li>
            <div>
              <h2>Telegram-бот</h2>
              <p className="helper">Уведомления владельцу</p>
            </div>
            <span className={state.settings.telegram ? 'service-status' : 'muted'}>
              {state.settings.telegram ? 'Подключено · демо' : 'Не подключён'}
            </span>
            <Link className="button secondary" to="/system/telegram">
              {state.settings.telegram ? 'Настроить' : 'Подключить'}
            </Link>
          </li>
        </ul>
      </section>
      {result && (
        <Notice title={result + ': пример успешного ответа'} tone="success">
          Сценарий проверки завершён. Реальное состояние интеграции не проверялось.
        </Notice>
      )}
      {modal && (
        <Modal title="Подключение GigaChat" onClose={() => setModal(false)}>
          <Notice title="Только пример подключения">
            В этой версии ключ API не нужен. Сервис не подключается и не анализирует материалы.
          </Notice>
          <p>Можно включить демонстрационное состояние, чтобы посмотреть результат настройки интерфейса.</p>
          <div className="modal-actions">
            <Button onClick={() => setModal(false)}>Отмена</Button>
            <Button
              variant="primary"
              onClick={() => {
                mutate((s) => {
                  s.settings.gigaChat = true;
                  logEvent(s, 'Подключение GigaChat · демо', 'Включено только демонстрационное состояние.');
                });
                setModal(false);
                notify('Состояние подключения включено только в демо.');
              }}
            >
              Включить демосценарий
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

function NotificationsPage() {
  const { state, mutate, notify } = useStore();
  const [selected, setSelected] = useState<string | null>(null);
  const notification = state.notifications.find((n) => n.id === selected);
  const unread = state.notifications.filter((n) => !n.read).length;
  const open = (id: string) => {
    setSelected(id);
    mutate((s) => {
      const n = s.notifications.find((n) => n.id === id);
      if (n) n.read = true;
    });
  };
  return (
    <>
      <PageHeader title="Уведомления" description="Новые работы, результаты проверок и состояние системы." />
      <div className="toolbar">
        <Button
          icon={<CheckCheck size={16} />}
          disabled={!unread}
          title={!unread ? 'Непрочитанных уведомлений нет' : undefined}
          onClick={() => {
            mutate((s) => {
              s.notifications.forEach((n) => {
                n.read = true;
              });
              logEvent(s, 'Уведомления прочитаны', 'Все демонстрационные уведомления отмечены прочитанными.');
            });
            notify('Все уведомления отмечены прочитанными.');
          }}
        >
          Прочитать все{unread ? ' (' + unread + ')' : ''}
        </Button>
        <Link className="button primary" to="/system/telegram">
          Настроить уведомления
        </Link>
      </div>
      {state.notifications.length ? (
        <section className="panel notification-panel">
          <Table label="Уведомления">
            <thead>
              <tr>
                <th>Событие</th>
                <th>Время</th>
                <th>Важность</th>
              </tr>
            </thead>
            <tbody>
              {state.notifications.map((n) => (
                <tr key={n.id} className={n.read ? '' : 'notification-unread'}>
                  <td>
                    <button className="table-text-button" onClick={() => open(n.id)}>
                      {!n.read && <span className="unread-dot" aria-label="Не прочитано" />}
                      {n.title}
                    </button>
                    <small>{n.detail}</small>
                  </td>
                  <td>
                    <time dateTime={n.date}>{formatDateTime(n.date)}</time>
                  </td>
                  <td>
                    <span className={'notification-level ' + n.level}>
                      {n.level === 'error'
                        ? 'Важно'
                        : n.level === 'warning'
                          ? 'Предупреждение'
                          : 'Информация'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      ) : (
        <EmptyState
          title="Новых уведомлений нет"
          description="Здесь появятся результаты действий в демонстрации."
        />
      )}
      <p className="helper">Все уведомления относятся только к демонстрационным данным.</p>
      {notification && (
        <Modal title={notification.title} onClose={() => setSelected(null)}>
          <p className="muted">
            <time dateTime={notification.date}>{formatDateTime(notification.date)}</time> · демо
          </p>
          <p>{notification.detail}</p>
          <Notice>Событие подготовлено для демонстрации. Реальная проверка не выполнялась.</Notice>
          <div className="modal-actions">
            <Button onClick={() => setSelected(null)}>Закрыть</Button>
          </div>
        </Modal>
      )}
    </>
  );
}

function SettingsPage() {
  const { state, mutate, notify, reset } = useStore();
  const [name, setName] = useState(state.settings.name);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<'reset' | 'sessions' | null>(null);
  const [password, setPassword] = useState(false);
  useEffect(() => setName(state.settings.name), [state.settings.name]);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Введите имя владельца.');
      return;
    }
    if (
      mutate((s) => {
        s.settings.name = name.trim().slice(0, 80);
        logEvent(s, 'Настройки сохранены', 'Обновлено имя демонстрационного владельца.');
      })
    ) {
      setError('');
      notify('Настройки сохранены в этом браузере.');
    }
  };
  return (
    <>
      <PageHeader title="Настройки" description="Управление личным облаком, доступом и хранением." />
      <form className="panel settings-panel" onSubmit={save} noValidate>
        <section className="settings-section">
          <h2>Единственный аккаунт</h2>
          <div className="system-columns">
            <div className="field-stack">
              <Field label="Имя владельца" error={error}>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  autoComplete="off"
                  aria-invalid={!!error}
                  required
                />
              </Field>
              <Field label="Логин">
                <input value="owner" readOnly aria-describedby="demo-owner-account" />
              </Field>
            </div>
            <Notice title="Открытая регистрация отключена">
              <span id="demo-owner-account">
                Постоянный аккаунт владельца один. Здесь используется демонстрационная учётная запись.
              </span>
            </Notice>
          </div>
        </section>
        <section className="settings-section">
          <h2>Вход и безопасность</h2>
          <div className="actions">
            <Button type="button" onClick={() => setPassword(true)}>
              Изменить пароль
            </Button>
            <Link className="button secondary" to="/system/2fa">
              {state.settings.twoFactor ? 'Управление 2FA' : 'Настроить 2FA'}
            </Link>
            <Button
              type="button"
              disabled={!state.settings.extraSession}
              onClick={() => setConfirm('sessions')}
            >
              Завершить другие сессии
            </Button>
          </div>
          <p className="helper">
            Настройки демонстрируют сценарий. Настоящая защита аккаунта в этой версии не реализуется.
          </p>
        </section>
        <section className="settings-section">
          <h2>Хранилище</h2>
          <p className="muted">{state.settings.lowStorage ? '36,8' : '12,4'} ГБ из 40 ГБ · условный объём</p>
          <div className="metric-track">
            <span style={{ width: (state.settings.lowStorage ? 92 : 31) + '%' }} />
          </div>
          <p className="helper">Работы, исходные файлы и развёрнутые сайты — демонстрационный пример.</p>
          <Link className="text-link" to="/system/storage">
            Управление хранилищем →
          </Link>
        </section>
        <div className="actions">
          <Button type="submit" variant="primary">
            Сохранить изменения
          </Button>
          <Link className="button secondary" to="/system/sessions">
            Активные сессии
          </Link>
        </div>
      </form>
      <section className="panel reset-panel">
        <h2>Демонстрационные данные</h2>
        <p>
          Вернуть исходные работы, группы и настройки. Изменения, сделанные вами в этой демоверсии, будут
          удалены.
        </p>
        <Button variant="danger" onClick={() => setConfirm('reset')}>
          Сбросить демоданные
        </Button>
      </section>
      {confirm === 'reset' && (
        <Confirm
          title="Сбросить демонстрацию?"
          description="Все локальные изменения ARHIV будут заменены исходным примером. Другие данные браузера останутся на месте."
          confirm="Сбросить демоданные"
          danger
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            reset();
            setConfirm(null);
            setError('');
          }}
        />
      )}
      {confirm === 'sessions' && (
        <Confirm
          title="Завершить другие сессии?"
          description="Будет закрыта только условная вторая сессия из демонстрационного списка. Этот браузер останется активным."
          confirm="Завершить сессии"
          danger
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            mutate((s) => {
              s.settings.extraSession = false;
              logEvent(
                s,
                'Дополнительные сессии завершены',
                'Демонстрационный сценарий, без изменения реальных сессий.',
              );
            });
            setConfirm(null);
            notify('Демонстрационные сессии завершены.');
          }}
        />
      )}
      {password && <PasswordDialog onClose={() => setPassword(false)} />}
    </>
  );
}

function PasswordDialog({ onClose }: { onClose: () => void }) {
  const { mutate, notify } = useStore();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  return (
    <Modal title="Изменить пароль" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (current !== 'demo') {
            setError('Для примера введите текущий пароль demo.');
            return;
          }
          if (next.length < 4) {
            setError('Тестовый пароль должен содержать не менее 4 символов.');
            return;
          }
          if (next !== repeat) {
            setError('Тестовые пароли не совпадают.');
            return;
          }
          mutate((s) =>
            logEvent(
              s,
              'Проверена форма изменения пароля',
              'В демонстрации пароль не сохраняется. Вход остаётся owner / demo.',
            ),
          );
          notify('Форма проверена. Вход в демо остаётся owner / demo.');
          onClose();
        }}
      >
        <Notice title="Проверка формы, без изменения пароля">
          Используйте только тестовые значения. Они не сохраняются; данные для входа остаются owner / demo.
        </Notice>
        <div className="field-stack">
          <Field label="Текущий тестовый пароль">
            <input
              type="password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              autoComplete="off"
              required
              maxLength={80}
            />
          </Field>
          <Field label="Новый тестовый пароль">
            <input
              type="password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              autoComplete="off"
              required
              maxLength={80}
            />
          </Field>
          <Field label="Повторите тестовый пароль">
            <input
              type="password"
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
              autoComplete="off"
              required
              maxLength={80}
            />
          </Field>
        </div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button type="button" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" variant="primary">
            Проверить форму
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function SessionsPage() {
  const { state, mutate, notify } = useStore();
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <PageHeader
        title="Активные сессии"
        description="Иллюстрация управления устройствами. Реальные сессии не запрашиваются."
      />
      <section className="panel sessions-panel">
        <Table label="Демонстрационные сессии">
          <thead>
            <tr>
              <th>Устройство</th>
              <th>Последняя активность</th>
              <th>Статус</th>
              <th>Действие</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Текущий браузер · демо</td>
              <td>Только что</td>
              <td>
                <span className="service-status">Текущая</span>
              </td>
              <td>
                <span className="muted">—</span>
              </td>
            </tr>
            {state.settings.extraSession && (
              <tr>
                <td>Safari · телефон · пример</td>
                <td>10 дек. 2026, 14:02</td>
                <td>Активна · демо</td>
                <td>
                  <Button variant="ghost" onClick={() => setConfirm(true)}>
                    Завершить
                  </Button>
                </td>
              </tr>
            )}
          </tbody>
        </Table>
      </section>
      <div className="actions session-actions">
        <Button variant="danger" disabled={!state.settings.extraSession} onClick={() => setConfirm(true)}>
          Завершить остальные сессии
        </Button>
      </div>
      {!state.settings.extraSession && (
        <Notice tone="success">Дополнительных демонстрационных сессий нет.</Notice>
      )}
      {confirm && (
        <Confirm
          title="Завершить дополнительную сессию?"
          description="Это локальное изменение демонстрационного списка. Реальные устройства затронуты не будут."
          danger
          confirm="Завершить сессию"
          onClose={() => setConfirm(false)}
          onConfirm={() => {
            mutate((s) => {
              s.settings.extraSession = false;
              logEvent(s, 'Сессия завершена', 'Условное устройство: Safari · телефон.');
            });
            setConfirm(false);
            notify('Демонстрационная сессия завершена.');
          }}
        />
      )}
    </>
  );
}

function TwoFactorPage() {
  const { state, mutate, notify } = useStore();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (code !== '123456') {
      setError('Введите демонстрационный код 123456.');
      return;
    }
    mutate((s) => {
      s.settings.twoFactor = true;
      logEvent(
        s,
        'Двухфакторная защита · демо',
        'Включён дополнительный демонстрационный шаг входа с кодом 123456.',
      );
    });
    setCode('');
    setError('');
    notify('Включён демонстрационный шаг 2FA.');
  };
  return (
    <>
      <PageHeader
        title="Двухфакторная защита"
        description="Пример дополнительного подтверждения входа владельца."
      />
      <section className="panel two-factor-panel">
        <h2>Подключение приложения-аутентификатора</h2>
        <Notice title="Демонстрационная настройка">
          Настоящий секрет и QR для аутентификатора не создаются. Введите тестовый код <strong>123456</strong>
          , чтобы посмотреть дополнительный шаг входа.
        </Notice>
        {state.settings.twoFactor ? (
          <>
            <div className="two-factor-enabled">
              <ShieldCheck size={25} />
              <div>
                <h3>Демонстрационный шаг включён</h3>
                <p>При входе с owner / demo появится поле для кода 123456.</p>
              </div>
            </div>
            <Button variant="danger" onClick={() => setConfirm(true)}>
              Отключить 2FA
            </Button>
          </>
        ) : (
          <form className="field-stack short-form" onSubmit={submit}>
            <Field label="Код подтверждения" error={error}>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Введите 6 цифр"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                maxLength={6}
                required
                aria-invalid={!!error}
              />
            </Field>
            <div>
              <Button variant="primary" type="submit">
                Включить 2FA
              </Button>
            </div>
          </form>
        )}
      </section>
      {confirm && (
        <Confirm
          title="Отключить демонстрационный шаг?"
          description="При следующем входе будет достаточно owner / demo. Настоящая защита аккаунтов не изменяется."
          danger
          confirm="Отключить 2FA"
          onClose={() => setConfirm(false)}
          onConfirm={() => {
            mutate((s) => {
              s.settings.twoFactor = false;
              logEvent(s, 'Демонстрационный шаг 2FA отключён');
            });
            setConfirm(false);
            notify('Шаг 2FA выключен в демонстрации.');
          }}
        />
      )}
    </>
  );
}

function TelegramPage() {
  const { state, mutate, notify } = useStore();
  const [chat, setChat] = useState(state.settings.telegram ? 'demo' : '');
  const [newWorks, setNewWorks] = useState(state.settings.notifyNew);
  const [security, setSecurity] = useState(state.settings.notifySecurity);
  const [system, setSystem] = useState(state.settings.notifySystem);
  const [resources, setResources] = useState(state.settings.notifyResources);
  const [recovery, setRecovery] = useState(state.settings.notifyRecovery);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState('');
  const save = (event: FormEvent) => {
    event.preventDefault();
    mutate((s) => {
      s.settings.telegram = chat === 'demo';
      s.settings.notifyNew = newWorks;
      s.settings.notifySecurity = security;
      s.settings.notifySystem = system;
      s.settings.notifyResources = resources;
      s.settings.notifyRecovery = recovery;
      logEvent(
        s,
        'Настройки уведомлений сохранены',
        'Локальные настройки демо. Сообщения в Telegram не отправляются.',
      );
    });
    setError('');
    notify('Демонстрационные настройки сохранены.');
  };
  return (
    <>
      <PageHeader
        title="Подключение Telegram"
        description="Категории уведомлений и демонстрация настройки."
      />
      <form className="panel telegram-panel" onSubmit={save}>
        <Notice title="Telegram не подключается">
          Токен ниже — фиксированное тестовое значение. Настоящие токены не вводятся, сообщения не
          отправляются.
        </Notice>
        <div className="form-grid">
          <Field label="Токен бота · демо">
            <input type="password" value="DEMO-TOKEN" readOnly autoComplete="off" />
          </Field>
          <Field label="Чат владельца" error={error}>
            <select
              value={chat}
              onChange={(e) => {
                setChat(e.target.value);
                setChecked(false);
                setError('');
              }}
            >
              <option value="">Не подключён</option>
              <option value="demo">Демонстрационный чат</option>
            </select>
          </Field>
        </div>
        <Button
          type="button"
          onClick={() => {
            if (!chat) {
              setError('Выберите демонстрационный чат.');
              return;
            }
            setChecked(true);
            setError('');
            mutate((s) =>
              logEvent(
                s,
                'Проверка Telegram · демо',
                'Показан условный успешный ответ без сетевого запроса.',
              ),
            );
          }}
        >
          Проверить подключение
        </Button>
        {checked && (
          <p className="success-message" role="status">
            <Check size={16} />
            Демонстрационная проверка завершена. Соединение не создавалось.
          </p>
        )}
        <section className="notification-preferences">
          <h2>Какие уведомления отправлять</h2>
          <label className="check-label">
            <input type="checkbox" checked={newWorks} onChange={(e) => setNewWorks(e.target.checked)} />
            <span>Новые работы и обновления</span>
          </label>
          <label className="check-label">
            <input type="checkbox" checked={security} onChange={(e) => setSecurity(e.target.checked)} />
            <span>Завершение проверок и угрозы</span>
          </label>
          <label className="check-label">
            <input type="checkbox" checked={system} onChange={(e) => setSystem(e.target.checked)} />
            <span>Ошибки обработки и интеграций</span>
          </label>
          <label className="check-label">
            <input type="checkbox" checked={resources} onChange={(e) => setResources(e.target.checked)} />
            <span>CPU, RAM и свободное место</span>
          </label>
          <label className="check-label">
            <input type="checkbox" checked={recovery} onChange={(e) => setRecovery(e.target.checked)} />
            <span>Восстановление сервисов</span>
          </label>
          <p className="helper">
            Категории сохраняются независимо друг от друга в этом браузере. Сообщения не отправляются.
          </p>
        </section>
        <div className="actions">
          <Button variant="primary" type="submit">
            Сохранить настройки
          </Button>
        </div>
      </form>
    </>
  );
}

export function LoginPage() {
  const { state, mutate, notify } = useStore();
  const navigate = useNavigate();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [help, setHelp] = useState(false);
  const fill = () => {
    setLogin('owner');
    setPassword('demo');
    setCode(state.settings.twoFactor ? '123456' : '');
    setError('');
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (login.trim() !== 'owner' || password !== 'demo') {
      setError('Используйте демонстрационные данные: owner / demo.');
      return;
    }
    if (state.settings.twoFactor && code !== '123456') {
      setError('Введите демонстрационный код 123456.');
      return;
    }
    try {
      sessionStorage.setItem('arhiv-demo:owner', 'true');
    } catch {
      /* The demo can continue without an authentication marker. */
    }
    mutate((s) =>
      logEvent(
        s,
        'Вход владельца · демо',
        'Открыт демонстрационный интерфейс. Настоящая авторизация не выполнялась.',
      ),
    );
    notify('Вы вошли в демонстрационную библиотеку.');
    navigate('/library');
  };
  return (
    <div className="login-layout">
      <aside className="login-brand">
        <Link className="login-logo" to="/library">
          arhiv.<small>ЛИЧНОЕ ОБЛАКО</small>
        </Link>
        <div>
          <h2>
            Ваши работы.
            <br />В одном месте.
          </h2>
          <p>
            Проекты, статьи и файлы — доступны
            <br />
            из единой библиотеки.
          </p>
        </div>
        <small>АРХИВ / ДЕМОНСТРАЦИЯ</small>
      </aside>
      <main className="login-main">
        <section className="panel login-panel">
          <PageHeader title="Вход в Архив" description="Войдите, чтобы управлять библиотекой." />
          <form className="field-stack" onSubmit={submit}>
            <Field label="Логин">
              <input
                name="username"
                autoComplete="username"
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                placeholder="Введите логин"
                maxLength={80}
                required
              />
            </Field>
            <div className="field">
              <label className="field-label" htmlFor="login-password">
                Пароль
              </label>
              <span className="password-field">
                <input
                  id="login-password"
                  name="password"
                  autoComplete="current-password"
                  type={visible ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Введите пароль"
                  maxLength={80}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}
                  onClick={() => setVisible((v) => !v)}
                >
                  {visible ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </div>
            {state.settings.twoFactor && (
              <Field label="Код подтверждения">
                <input
                  autoComplete="off"
                  inputMode="numeric"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  maxLength={6}
                  required
                />
              </Field>
            )}
            {error && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
            <button className="text-button login-help" type="button" onClick={() => setHelp(true)}>
              Забыли пароль?
            </button>
            <div>
              <Button type="submit" variant="primary">
                Войти
              </Button>
            </div>
          </form>
          <div className="login-demo">
            <p>
              Демонстрационный вход: <strong>owner / demo</strong>
            </p>
            <small>Только для владельца. Регистрация отключена. Реальные пароли не нужны.</small>
          </div>
        </section>
      </main>
      {help && (
        <Modal title="Доступ к демонстрации" onClose={() => setHelp(false)}>
          <Notice title="Данные для входа">
            <p>
              Логин: <strong>owner</strong>
              <br />
              Пароль: <strong>demo</strong>
              {state.settings.twoFactor && (
                <>
                  <br />
                  Код: <strong>123456</strong>
                </>
              )}
            </p>
          </Notice>
          <p>
            <CircleHelp size={17} className="inline-icon" />
            Настоящая авторизация и восстановление доступа не подключены.
          </p>
          <div className="modal-actions">
            <Button onClick={() => setHelp(false)}>Закрыть</Button>
            <Button
              variant="primary"
              onClick={() => {
                fill();
                setHelp(false);
              }}
            >
              Заполнить демоданные
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
