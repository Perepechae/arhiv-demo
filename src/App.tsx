import { Component, Suspense, lazy, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Shell } from './components/Shell';
import { DemoToast, EmptyState } from './components/ui';
import { LibraryPage, CatalogsPage } from './features/Library';
import { WorkPage, VersionsPage, AccessPage, PublicViewPage } from './features/Work';
import { PublishingController } from './features/PublishingController';
const AddWorkPage = lazy(() =>
  import('./features/AddWork').then((module) => ({ default: module.AddWorkPage })),
);
const AssignmentsPage = lazy(() =>
  import('./features/Reception').then((module) => ({ default: module.AssignmentsPage })),
);
const AssignmentEditor = lazy(() =>
  import('./features/Reception').then((module) => ({ default: module.AssignmentEditor })),
);
const InboxPage = lazy(() =>
  import('./features/Reception').then((module) => ({ default: module.InboxPage })),
);
const SecurityPage = lazy(() =>
  import('./features/Reception').then((module) => ({ default: module.SecurityPage })),
);
const SecurityReportPage = lazy(() =>
  import('./features/Reception').then((module) => ({ default: module.SecurityReportPage })),
);
const StudentPage = lazy(() =>
  import('./features/Student').then((module) => ({ default: module.StudentPage })),
);
const OrganizationPage = lazy(() =>
  import('./features/Organization').then((module) => ({ default: module.OrganizationPage })),
);
const StudentDetailPage = lazy(() =>
  import('./features/Organization').then((module) => ({ default: module.StudentDetailPage })),
);
const GroupDetailPage = lazy(() =>
  import('./features/Organization').then((module) => ({ default: module.GroupDetailPage })),
);
const TeamDetailPage = lazy(() =>
  import('./features/Organization').then((module) => ({ default: module.TeamDetailPage })),
);
const SystemPage = lazy(() => import('./features/System').then((module) => ({ default: module.SystemPage })));
const LoginPage = lazy(() => import('./features/System').then((module) => ({ default: module.LoginPage })));
const StorageErrorPage = lazy(() =>
  import('./features/System').then((module) => ({ default: module.StorageErrorPage })),
);
const RuntimePage = lazy(() =>
  import('./features/Runtime').then((module) => ({ default: module.RuntimePage })),
);
const RemoteScreenPage = lazy(() =>
  import('./features/Runtime').then((module) => ({ default: module.RemoteScreenPage })),
);

class RouteErrorBoundary extends Component<{ children: ReactNode; routeKey: string }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidUpdate(previous: { children: ReactNode; routeKey: string }) {
    if (this.state.error && previous.routeKey !== this.props.routeKey) this.setState({ error: false });
  }
  render() {
    return this.state.error ? (
      <div style={{ padding: 32 }}>
        <EmptyState
          title="Не удалось открыть экран"
          description="Вернитесь в библиотеку. Если ошибка повторится, сбросьте демонстрационные данные в настройках."
          action={
            <a className="button primary" href={import.meta.env.BASE_URL}>
              Открыть библиотеку
            </a>
          }
        />
      </div>
    ) : (
      this.props.children
    );
  }
}
export function App() {
  const location = useLocation();
  return (
    <RouteErrorBoundary routeKey={location.pathname + location.search}>
      <PublishingController />
      <Suspense
        fallback={
          <div className="route-loading" role="status">
            Открываем ARHIV…
          </div>
        }
      >
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/submit/:linkId/*" element={<StudentPage />} />
          <Route path="/view/:id" element={<PublicViewPage />} />
          <Route element={<Shell />}>
            <Route index element={<Navigate to="/library" replace />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/catalogs" element={<CatalogsPage />} />
            <Route path="/catalog/:id" element={<LibraryPage />} />
            <Route path="/work/:id" element={<WorkPage />} />
            <Route path="/work/:id/versions" element={<VersionsPage />} />
            <Route path="/work/:id/access" element={<AccessPage />} />
            <Route path="/add" element={<AddWorkPage />} />
            <Route path="/article/new" element={<AddWorkPage article />} />
            <Route path="/assignments" element={<AssignmentsPage mode="assignments" />} />
            <Route path="/assignments/new" element={<AssignmentEditor />} />
            <Route path="/assignments/:id/edit" element={<AssignmentEditor />} />
            <Route path="/links" element={<AssignmentsPage mode="links" />} />
            <Route path="/links/new" element={<AssignmentEditor />} />
            <Route path="/links/:id/edit" element={<AssignmentEditor />} />
            <Route path="/inbox" element={<InboxPage />} />
            <Route path="/students" element={<OrganizationPage section="students" />} />
            <Route path="/students/:id" element={<StudentDetailPage />} />
            <Route path="/groups" element={<OrganizationPage section="groups" />} />
            <Route path="/groups/:id" element={<GroupDetailPage />} />
            <Route path="/teams" element={<OrganizationPage section="teams" />} />
            <Route path="/teams/:id" element={<TeamDetailPage />} />
            <Route path="/statistics" element={<OrganizationPage section="statistics" />} />
            <Route path="/trash" element={<OrganizationPage section="trash" />} />
            <Route path="/security/quarantine" element={<SecurityPage mode="quarantine" />} />
            <Route path="/security/reports" element={<SecurityPage mode="reports" />} />
            <Route path="/security/events" element={<SecurityPage mode="events" />} />
            <Route path="/security/report/:id" element={<SecurityReportPage />} />
            <Route path="/runtime" element={<RuntimePage section="active" />} />
            <Route path="/runtime/history" element={<RuntimePage section="history" />} />
            <Route path="/runtime/remote" element={<RemoteScreenPage />} />
            <Route path="/runtime/start/:id" element={<RuntimePage section="start" />} />
            <Route path="/runtime/session/:id" element={<RuntimePage section="session" />} />
            <Route path="/system/storage/full" element={<StorageErrorPage />} />
            {(
              [
                'monitor',
                'storage',
                'integrations',
                'notifications',
                'settings',
                'sessions',
                '2fa',
                'telegram',
              ] as const
            ).map((section) => (
              <Route key={section} path={`/system/${section}`} element={<SystemPage section={section} />} />
            ))}
            <Route
              path="*"
              element={
                <EmptyState
                  title="Страница не найдена"
                  description="Проверьте адрес или вернитесь к списку работ."
                  action={
                    <Link className="button primary" to="/library">
                      К библиотеке
                    </Link>
                  }
                />
              }
            />
          </Route>
        </Routes>
      </Suspense>
      <DemoToast />
    </RouteErrorBoundary>
  );
}
