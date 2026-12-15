import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Archive,
  Bell,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  Info,
  LogOut,
  Menu,
  Monitor,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useStore } from '../data/store';
import { Button, Confirm, Dropdown, Field, Modal, Notice } from './ui';
import { id, logEvent } from '../data/operations';

const sections = [
  {
    label: 'Библиотека',
    icon: BookOpen,
    items: [
      ['Все работы', '/library'],
      ['Каталоги', '/catalogs'],
      ['Сайты', '/library?type=site'],
      ['Документы', '/library?type=document'],
      ['Презентации', '/library?type=presentation'],
      ['Игры и программы', '/library?type=application'],
      ['Другие файлы', '/library?type=other'],
      ['Избранное', '/library?favorite=1'],
    ],
  },
  {
    label: 'Приём работ',
    icon: Archive,
    items: [
      ['Задания', '/assignments'],
      ['Ссылки для сдачи', '/links'],
      ['Входящие работы', '/inbox'],
    ],
  },
  {
    label: 'Организация',
    icon: Users,
    items: [
      ['Ученики', '/students'],
      ['Группы', '/groups'],
      ['Команды', '/teams'],
      ['Статистика', '/statistics'],
      ['Корзина', '/trash'],
    ],
  },
  {
    label: 'Безопасность',
    icon: ShieldCheck,
    items: [
      ['Карантин', '/security/quarantine'],
      ['Отчёты проверок', '/security/reports'],
      ['Журнал событий', '/security/events'],
    ],
  },
  {
    label: 'Демонстрации',
    icon: Monitor,
    items: [
      ['Активные демонстрации', '/runtime'],
      ['История запусков', '/runtime/history'],
    ],
  },
  {
    label: 'Система',
    icon: Settings,
    items: [
      ['Мониторинг', '/system/monitor'],
      ['Хранилище', '/system/storage'],
      ['Интеграции', '/system/integrations'],
      ['Уведомления', '/system/notifications'],
      ['Настройки', '/system/settings'],
    ],
  },
];

export function DemoInfo({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [resetting, setResetting] = useState(false);
  const { reset } = useStore();
  return (
    <>
      <Modal title="Демонстрационная версия" onClose={onClose}>
        <Notice title="ARHIV для портфолио">
          Все имена и работы вымышлены. Изменения хранятся только в этом браузере и доступны после обновления
          страницы.
        </Notice>
        <div className="prose">
          <h3>Что можно попробовать</h3>
          <p>
            Найдите работу, создайте каталог, отправьте учебный файл через форму ученика и примите его во
            входящих. Управляйте версиями, комментариями и составом команды.
          </p>
          <h3>Как устроена демонстрация</h3>
          <p>
            Серверы и внешние API не подключены. Проверки, системные показатели и Runtime — заранее
            подготовленные сценарии. Файлы не отправляются, их код не исполняется. Логин и код здесь
            показывают только последовательность экранов.
          </p>
        </div>
        <div className="actions">
          <Button
            variant="primary"
            onClick={() => {
              onClose();
              navigate('/submit/history-project');
            }}
          >
            Попробовать сдачу работы
          </Button>
          <Button onClick={() => setResetting(true)} icon={<RotateCcw size={15} />}>
            Сбросить демоданные
          </Button>
        </div>
      </Modal>
      {resetting && (
        <Confirm
          title="Сбросить демонстрационные данные?"
          description="Ваши локальные изменения будут заменены исходными примерами. Другие данные браузера не затрагиваются."
          confirm="Сбросить данные"
          danger
          onClose={() => setResetting(false)}
          onConfirm={() => {
            reset();
            setResetting(false);
            onClose();
            navigate('/library');
          }}
        />
      )}
    </>
  );
}
export function CatalogDialog({ onClose, parentId = '' }: { onClose: () => void; parentId?: string }) {
  const { state, mutate, notify } = useStore();
  const [name, setName] = useState('');
  const [parent, setParent] = useState(parentId);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Введите название каталога.');
      return;
    }
    if (
      state.catalogs.some((c) => c.name.toLowerCase() === name.trim().toLowerCase() && c.parentId === parent)
    ) {
      setError('В этом расположении уже есть каталог с таким названием.');
      return;
    }
    const catalogId = id('catalog');
    if (
      mutate((s) => {
        s.catalogs.push({ id: catalogId, name: name.trim(), parentId: parent });
        logEvent(s, 'Создан каталог', name.trim());
      })
    ) {
      notify('Каталог создан.');
      onClose();
      navigate(`/catalog/${catalogId}`);
    }
  }
  return (
    <Modal title="Создать каталог" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted">Объедините работы по предмету, группе или проекту.</p>
        <Field label="Название каталога" error={error}>
          <input
            autoFocus
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            maxLength={80}
            placeholder="Например, История"
            required
          />
        </Field>
        <Field label="Расположение">
          <select value={parent} onChange={(e) => setParent(e.target.value)}>
            <option value="">В корне библиотеки</option>
            {state.catalogs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="modal-actions">
          <Button type="button" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" variant="primary">
            Создать каталог
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function Shell() {
  const { state, storageWarning, toast, dismissToast } = useStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [compact, setCompact] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [createCatalog, setCreateCatalog] = useState(false);
  const [demo, setDemo] = useState(false);
  const activeSection =
    sections.find((s) =>
      s.items.some(
        ([, to]) =>
          location.pathname === to.split('?')[0] &&
          (!to.includes('?') || location.search === `?${to.split('?')[1]}`),
      ),
    )?.label ||
    (location.pathname.startsWith('/work') ||
    location.pathname.startsWith('/catalog') ||
    location.pathname === '/add'
      ? 'Библиотека'
      : '');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ Библиотека: true });
  useEffect(() => {
    setExpanded((x) => ({ ...x, [activeSection]: true }));
    setMobile(false);
  }, [activeSection, location.pathname]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    const h = document.querySelector<HTMLElement>('main h1');
    if (h) {
      h.tabIndex = -1;
      h.focus({ preventScroll: true });
    }
  }, [location.pathname]);
  const unread = state.notifications.filter((n) => !n.read).length;
  function sidebar(): ReactNode {
    return (
      <>
        <div className="brand">
          <Link to="/library" aria-label="ARHIV — все работы">
            arhiv.
          </Link>
          <span>ЛИЧНОЕ ОБЛАКО</span>
        </div>
        <nav className="sidebar-nav" aria-label="Основная навигация">
          {sections.map((section) => {
            const Icon = section.icon;
            return (
              <div key={section.label} className="nav-section">
                <div className="nav-section-heading">
                  <button
                    className={`section-toggle ${activeSection === section.label ? 'current-section' : ''}`}
                    aria-expanded={!!expanded[section.label]}
                    title={compact ? section.label : undefined}
                    onClick={() => {
                      if (compact) setCompact(false);
                      setExpanded((x) => ({ ...x, [section.label]: !x[section.label] }));
                    }}
                  >
                    {compact ? (
                      <Icon size={20} />
                    ) : (
                      <>
                        <span>{section.label}</span>
                        {expanded[section.label] ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      </>
                    )}
                  </button>
                  {section.label === 'Библиотека' && !compact && (
                    <button
                      className="catalog-plus"
                      aria-label="Создать каталог"
                      onClick={() => setCreateCatalog(true)}
                    >
                      <Plus size={14} />
                    </button>
                  )}
                </div>
                {expanded[section.label] && !compact && (
                  <div className="nav-items">
                    {section.items.map(([label, to]) => {
                      const isActive =
                        location.pathname === to.split('?')[0] &&
                        location.search === (to.includes('?') ? `?${to.split('?')[1]}` : '');
                      return (
                        <NavLink
                          key={to}
                          to={to}
                          className={() => `nav-link ${isActive ? 'active' : ''}`}
                          aria-current={isActive ? 'page' : undefined}
                        >
                          {label}
                          {to === '/inbox' && (
                            <span className="nav-count">
                              {
                                state.works.filter(
                                  (w) =>
                                    !w.deletedAt &&
                                    w.versions.some((v) => ['pending', 'checking'].includes(v.status)),
                                ).length
                              }
                            </span>
                          )}
                        </NavLink>
                      );
                    })}
                    {section.label === 'Библиотека' &&
                      state.catalogs.map((c) => (
                        <Link
                          className={`nav-link catalog-nav ${location.pathname === `/catalog/${c.id}` ? 'active' : ''}`}
                          key={c.id}
                          to={`/catalog/${c.id}`}
                          title={c.name}
                        >
                          <span className="folder-marker">{c.parentId ? '·' : '▱'}</span>
                          <span>{c.name}</span>
                        </Link>
                      ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <Button
            variant="ghost"
            onClick={() => setCompact(!compact)}
            aria-label={compact ? 'Развернуть меню' : 'Свернуть меню'}
            icon={compact ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          >
            {!compact && 'Свернуть меню'}
          </Button>
          {!compact && (
            <>
              <Link className="system-indicator" to="/system/monitor">
                <span className="status-dot" />
                Система · демо
              </Link>
              <p>Хранилище · 12,4 из 40 ГБ</p>
              <div className="storage-meter">
                <span style={{ width: state.settings.lowStorage ? '92%' : '31%' }} />
              </div>
            </>
          )}
        </div>
      </>
    );
  }
  return (
    <div className={`app-shell ${compact ? 'sidebar-compact' : ''}`}>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
      >
        Перейти к содержимому
      </a>
      <aside className="sidebar">{sidebar()}</aside>
      <div className="app-body">
        <header className="topbar">
          <Link to="/library" className="mobile-brand" aria-label="ARHIV — все работы">
            arhiv.
          </Link>
          <div className="breadcrumbs">
            {activeSection || 'Библиотека'}
            <span>/</span>
            <span>
              {sections
                .flatMap((s) => s.items)
                .find(([, to]) => to === location.pathname + location.search)?.[0] || 'Работа'}
            </span>
          </div>
          <div className="topbar-actions">
            <button className="demo-chip" onClick={() => setDemo(true)}>
              <span className="demo-dot" />
              Демо<span className="demo-desktop"> · данные в браузере</span>
            </button>
            <Link
              className="notification-button"
              aria-label={`Уведомления: ${unread} непрочитанных`}
              to="/system/notifications"
            >
              <Bell size={18} />
              {unread > 0 && <span />}
            </Link>
            <Dropdown
              label="Меню владельца"
              trigger={
                <span className="avatar" aria-hidden="true">
                  {state.settings.name[0] || 'В'}
                </span>
              }
            >
              <span className="dropdown-label">{state.settings.name} · демо</span>
              <Link to="/system/settings">
                <Settings size={15} />
                Настройки
              </Link>
              <button onClick={() => setDemo(true)}>
                <Info size={15} />О демонстрации
              </button>
              <Link to="/submit/history-project">
                <Users size={15} />
                Режим ученика
              </Link>
              <button onClick={() => navigate('/login')}>
                <LogOut size={15} />
                Выйти
              </button>
            </Dropdown>
            <Button
              className="mobile-menu-button"
              aria-label="Открыть меню"
              onClick={() => setMobile(true)}
              icon={<Menu size={18} />}
            >
              Меню
            </Button>
          </div>
        </header>
        {storageWarning && (
          <div className="storage-warning" role="status">
            {storageWarning}
          </div>
        )}
        <main id="main-content" tabIndex={-1} className="main-content">
          <Outlet />
        </main>
      </div>
      {mobile && (
        <Modal title="Навигация" onClose={() => setMobile(false)}>
          <div className="mobile-nav">
            {sections.map((s) => (
              <section key={s.label}>
                <h3>{s.label}</h3>
                {s.items.map(([label, to]) => (
                  <Link key={to} onClick={() => setMobile(false)} to={to}>
                    {label}
                  </Link>
                ))}
              </section>
            ))}
            <Button
              onClick={() => {
                setMobile(false);
                setCreateCatalog(true);
              }}
              icon={<FolderPlus size={16} />}
            >
              Создать каталог
            </Button>
          </div>
        </Modal>
      )}
      {createCatalog && <CatalogDialog onClose={() => setCreateCatalog(false)} />}{' '}
      {demo && <DemoInfo onClose={() => setDemo(false)} />}{' '}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.message}</span>
          {toast.undo && (
            <button
              onClick={() => {
                toast.undo?.();
                dismissToast();
              }}
            >
              Отменить
            </button>
          )}
          <button aria-label="Скрыть уведомление" onClick={dismissToast}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
