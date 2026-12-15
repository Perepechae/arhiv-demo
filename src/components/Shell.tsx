import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Archive,
  Bell,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  LogOut,
  Menu,
  Monitor,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useStore } from '../data/store';
import { Button, Confirm, Dropdown, Modal, Notice } from './ui';
import { CatalogDialog, CatalogTree } from './Catalogs';

const sections = [
  {
    label: 'Библиотека',
    icon: BookOpen,
    items: [['Все работы', '/library']],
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
export function Shell() {
  const { state, storageWarning } = useStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [compact, setCompact] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [createCatalog, setCreateCatalog] = useState(false);
  const [demo, setDemo] = useState(false);
  const activeSection = /^\/(library|catalogs?|work|add|article)(\/|$)/.test(location.pathname)
    ? 'Библиотека'
    : /^\/(assignments|links|inbox)(\/|$)/.test(location.pathname)
      ? 'Приём работ'
      : /^\/(students|groups|teams|statistics|trash)(\/|$)/.test(location.pathname)
        ? 'Организация'
        : location.pathname.startsWith('/security')
          ? 'Безопасность'
          : location.pathname.startsWith('/runtime')
            ? 'Демонстрации'
            : location.pathname.startsWith('/system')
              ? 'Система'
              : '';
  const pathParts = location.pathname.split('/');
  const detailTitle =
    pathParts[1] === 'catalog'
      ? state.catalogs.find((catalog) => catalog.id === pathParts[2])?.name
      : pathParts[1] === 'work'
        ? pathParts[3] === 'versions'
          ? 'История версий'
          : pathParts[3] === 'access'
            ? 'Доступ и обновления'
            : state.works.find((work) => work.id === pathParts[2])?.title
        : pathParts[1] === 'students'
          ? state.students.find((student) => student.id === pathParts[2])?.name
          : pathParts[1] === 'groups'
            ? state.groups.find((group) => group.id === pathParts[2])?.name
            : undefined;
  const pageTitle =
    sections.flatMap((section) => section.items).find(([, to]) => to === location.pathname)?.[0] ||
    detailTitle ||
    (
      {
        '/catalogs': 'Каталоги',
        '/add': 'Добавить работу',
        '/article/new': 'Новая статья',
        '/system/sessions': 'Активные сессии',
        '/system/2fa': 'Двухфакторная аутентификация',
        '/system/telegram': 'Telegram',
        '/system/storage/full': 'Недостаточно места',
        '/runtime/remote': 'Удалённый экран приложения',
      } as Record<string, string>
    )[location.pathname] ||
    (pathParts[1] === 'runtime'
      ? 'Демонстрация'
      : pathParts[1] === 'assignments' || pathParts[1] === 'links'
        ? 'Параметры задания'
        : pathParts[1] === 'security'
          ? 'Отчёт проверки'
          : pathParts[1] === 'teams'
            ? 'Состав команды'
            : 'Страница не найдена');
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
  function sidebar(mobileMode = false): ReactNode {
    const isCompact = compact && !mobileMode;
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
                    title={isCompact ? section.label : undefined}
                    onClick={() => {
                      if (isCompact) setCompact(false);
                      setExpanded((x) => ({ ...x, [section.label]: !x[section.label] }));
                    }}
                  >
                    {isCompact ? (
                      <Icon size={20} />
                    ) : (
                      <>
                        <span>{section.label}</span>
                        {expanded[section.label] ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      </>
                    )}
                  </button>
                  {section.label === 'Библиотека' && !isCompact && (
                    <button
                      className="catalog-plus"
                      aria-label="Создать каталог"
                      onClick={() => setCreateCatalog(true)}
                    >
                      <Plus size={14} />
                    </button>
                  )}
                </div>
                {expanded[section.label] && !isCompact && (
                  <div className="nav-items">
                    {section.items.map(([label, to]) => {
                      const isActive =
                        location.pathname === to.split('?')[0] &&
                        (!to.includes('?') || location.search === `?${to.split('?')[1]}`);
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
                    {section.label === 'Библиотека' && <CatalogTree onNavigate={() => setMobile(false)} />}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        {!mobileMode && (
          <div className="sidebar-bottom">
            <Button
              variant="ghost"
              onClick={() => setCompact(!compact)}
              aria-label={isCompact ? 'Развернуть меню' : 'Свернуть меню'}
              icon={isCompact ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
            >
              {!isCompact && 'Свернуть меню'}
            </Button>
            {!isCompact && (
              <>
                <Link className="system-indicator" to="/system/monitor">
                  <span className="status-dot" />
                  Система · демо
                </Link>
                <p>Хранилище · {state.settings.lowStorage ? '36,8' : '12,4'} из 40 ГБ</p>
                <div className="storage-meter">
                  <span style={{ width: state.settings.lowStorage ? '92%' : '31%' }} />
                </div>
              </>
            )}
          </div>
        )}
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
            <span title={pageTitle}>{pageTitle}</span>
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
          <div className="mobile-nav">{sidebar(true)}</div>
        </Modal>
      )}
      {createCatalog && <CatalogDialog onClose={() => setCreateCatalog(false)} />}{' '}
      {demo && <DemoInfo onClose={() => setDemo(false)} />}{' '}
    </div>
  );
}
