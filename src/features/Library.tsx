import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Folder,
  FolderInput,
  Grid2X2,
  List,
  MoreHorizontal,
  Plus,
  QrCode,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../data/store';
import { formatDate, restoreWorks, trashWorks } from '../data/operations';
import {
  type Work,
  type WorkType,
  type WorkStatus,
  typeLabels,
  statusLabels,
  statuses,
  workTypes,
} from '../data/schema';
import {
  Button,
  Confirm,
  Dropdown,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  SearchField,
  Status,
  Table,
} from '../components/ui';
import { Cover } from '../components/Cover';
import { CatalogBreadcrumbs, CatalogDialog, CatalogMenu } from '../components/Catalogs';
import { catalogOptions, moveWorks } from '../data/catalogs';
import { QrDialog } from './Work';

type LibraryFilterValues = {
  type: string;
  group: string;
  assignment: string;
  status: string;
  favorite: boolean;
};
function LibraryFilters({
  initial,
  onClose,
  onApply,
}: {
  initial: LibraryFilterValues;
  onClose: () => void;
  onApply: (values: LibraryFilterValues) => void;
}) {
  const { state } = useStore();
  const [values, setValues] = useState(initial);
  const change = (key: keyof LibraryFilterValues, value: string | boolean) =>
    setValues((current) => ({ ...current, [key]: value }));
  return (
    <Modal title="Фильтры библиотеки" className="filter-drawer" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onApply(values);
        }}
      >
        <Field label="Тип работы">
          <select value={values.type} onChange={(event) => change('type', event.target.value)}>
            <option value="">Все типы</option>
            {workTypes.map((type) => (
              <option key={type} value={type}>
                {typeLabels[type]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Группа">
          <select value={values.group} onChange={(event) => change('group', event.target.value)}>
            <option value="">Все группы</option>
            {state.groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Задание">
          <select value={values.assignment} onChange={(event) => change('assignment', event.target.value)}>
            <option value="">Все задания</option>
            {state.assignments.map((assignment) => (
              <option key={assignment.id} value={assignment.id}>
                {assignment.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Статус">
          <select value={values.status} onChange={(event) => change('status', event.target.value)}>
            <option value="">Все статусы</option>
            {statuses.map((status) => (
              <option key={status} value={status}>
                {statusLabels[status]}
              </option>
            ))}
          </select>
        </Field>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={values.favorite}
            onChange={(event) => change('favorite', event.target.checked)}
          />
          Только избранное
        </label>
        <div className="modal-actions">
          <Button
            type="button"
            onClick={() => setValues({ type: '', group: '', assignment: '', status: '', favorite: false })}
          >
            Сбросить
          </Button>
          <Button type="submit" variant="primary">
            Показать работы
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function MoveDialog({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const { state, mutate, notify } = useStore();
  const [catalog, setCatalog] = useState('');
  return (
    <Modal title="Переместить в каталог" onClose={onClose}>
      <p>Выбрано работ: {ids.length}. Типы и версии файлов сохранятся.</p>
      <Field label="Каталог">
        <select value={catalog} onChange={(e) => setCatalog(e.target.value)}>
          <option value="">Без каталога</option>
          {catalogOptions(state.catalogs).map(({ catalog: c, path }) => (
            <option value={c.id} key={c.id}>
              {path}
            </option>
          ))}
        </select>
      </Field>
      <div className="modal-actions">
        <Button onClick={onClose}>Отмена</Button>
        <Button
          variant="primary"
          onClick={() => {
            let previous: ReturnType<typeof moveWorks> = [];
            if (
              !mutate((s) => {
                previous = moveWorks(s, ids, catalog);
              })
            )
              return;
            notify(
              'Работы перемещены.',
              () =>
                mutate((s) => {
                  for (const saved of previous) {
                    const work = s.works.find((item) => item.id === saved.id);
                    if (work?.catalogId === catalog)
                      work.catalogId = s.catalogs.some((item) => item.id === saved.catalogId)
                        ? saved.catalogId
                        : '';
                  }
                }),
              10000,
            );
            onClose();
          }}
        >
          Переместить
        </Button>
      </div>
    </Modal>
  );
}

function WorkCard({
  work,
  selected,
  onSelect,
  onQr,
  onDelete,
  onMove,
}: {
  work: Work;
  selected: boolean;
  onSelect: () => void;
  onQr: () => void;
  onDelete: () => void;
  onMove: () => void;
}) {
  const { state, mutate, notify } = useStore();
  const author = work.authors
    .map((id) => state.students.find((s) => s.id === id)?.name || 'Демо-ученик')
    .join(', ');
  const canOpenSite =
    work.type === 'site' &&
    work.trustedDemo &&
    work.status !== 'blocked' &&
    work.versions.find((version) => version.id === work.activeVersion)?.status === 'ready';
  function favorite() {
    mutate((s) => {
      const w = s.works.find((w) => w.id === work.id);
      if (w) w.favorite = !w.favorite;
    });
    notify(work.favorite ? 'Работа удалена из избранного.' : 'Работа добавлена в избранное.');
  }
  return (
    <article className={`work-card ${selected ? 'selected' : ''}`} aria-label={work.title}>
      <label className="card-checkbox">
        <input type="checkbox" aria-label={`Выбрать: ${work.title}`} checked={selected} onChange={onSelect} />
      </label>
      {work.favorite && (
        <button
          className="card-favorite"
          onClick={favorite}
          aria-label={`Убрать из избранного: ${work.title}`}
        >
          <Star size={15} fill="currentColor" />
        </button>
      )}
      <Link to={`/work/${work.id}`} className="cover-link" tabIndex={-1} aria-hidden="true">
        <Cover work={work} />
      </Link>
      <div className="tablet-card-summary">
        <Link
          className={`tablet-card-preview ${['article', 'presentation'].includes(work.type) ? 'cream' : ''}`}
          to={`/work/${work.id}`}
        >
          {work.title}
        </Link>
        <p>
          {work.number} · {state.groups.find((group) => group.id === work.groupId)?.name || 'Без группы'} · v
          {work.versions.find((version) => version.id === work.activeVersion)?.number || 1}
        </p>
        {work.status !== 'ready' && <Status status={work.status} />}
      </div>
      <div className="card-body">
        <p className="card-meta">
          {typeLabels[work.type]} · {formatDate(work.updatedAt)}
        </p>
        <Link className="card-title" to={`/work/${work.id}`} title={work.title}>
          {work.title}
        </Link>
        <p className="card-author">{author}</p>
        {work.status !== 'ready' && <Status status={work.status} />}
      </div>
      <div className="card-footer">
        <div className="actions">
          <Link className="text-link" to={canOpenSite ? `/view/${work.id}` : `/work/${work.id}`}>
            {work.type === 'site'
              ? canOpenSite
                ? 'Открыть сайт'
                : 'Подробнее'
              : work.type === 'article'
                ? 'Читать статью'
                : work.type === 'presentation' || work.type === 'image'
                  ? 'Посмотреть'
                  : 'Открыть файл'}
            <ArrowUpRight size={12} />
          </Link>
          {canOpenSite && (
            <Button
              variant="ghost"
              onClick={onQr}
              aria-label={`QR-код: ${work.title}`}
              icon={<QrCode size={14} />}
            />
          )}
        </div>
        <Dropdown label={`Действия: ${work.title}`} trigger={<MoreHorizontal size={17} />}>
          <Link to={`/work/${work.id}`}>Подробнее о работе</Link>
          <button onClick={favorite}>
            <Star size={14} />
            {work.favorite ? 'Убрать из избранного' : 'В избранное'}
          </button>
          <button onClick={onMove}>
            <FolderInput size={14} />В каталог
          </button>
          <button onClick={onDelete} className="text-danger">
            <Trash2 size={14} />В корзину
          </button>
        </Dropdown>
      </div>
    </article>
  );
}

export function LibraryPage() {
  const { state, mutate, notify } = useStore();
  const { id: catalogId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('q') || '';
  const group = searchParams.get('group') || '';
  const assignment = searchParams.get('assignment') || '';
  const status = searchParams.get('status') || '';
  const sort = searchParams.get('sort') || 'default';
  const view = searchParams.get('view') === 'list' ? 'list' : 'grid';
  const [selected, setSelected] = useState<string[]>([]);
  const [filters, setFilters] = useState(false);
  const [qr, setQr] = useState<Work | null>(null);
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const [moveIds, setMoveIds] = useState<string[]>([]);
  const type = searchParams.get('type') || '';
  const favorites = searchParams.get('favorite') === '1';
  const catalog = state.catalogs.find((c) => c.id === catalogId);
  const works = useMemo(
    () =>
      state.works
        .filter(
          (w) =>
            !w.deletedAt &&
            (!status || w.status === status) &&
            (!catalogId || w.catalogId === catalogId) &&
            (!favorites || w.favorite) &&
            (!type || w.type === type) &&
            (!group || w.groupId === group) &&
            (!assignment || w.assignmentId === assignment) &&
            (!query ||
              `${w.title} ${w.number} ${state.groups.find((g) => g.id === w.groupId)?.name || ''} ${w.authors.map((id) => state.students.find((s) => s.id === id)?.name).join(' ')}`
                .toLowerCase()
                .includes(query.toLowerCase())),
        )
        .sort((a, b) =>
          sort === 'title'
            ? a.title.localeCompare(b.title, 'ru')
            : sort === 'new'
              ? b.updatedAt.localeCompare(a.updatedAt)
              : sort === 'old'
                ? a.updatedAt.localeCompare(b.updatedAt)
                : 0,
        ),
    [state, catalogId, favorites, type, group, assignment, status, query, sort],
  );
  const visibleSelected = selected.filter((id) => works.some((w) => w.id === id));
  function toggle(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }
  function deleteSelected() {
    const ids = [...deleteIds];
    mutate((s) => trashWorks(s, ids));
    setDeleteIds([]);
    setSelected([]);
    notify(`В корзину перемещено работ: ${ids.length}`, () => mutate((s) => restoreWorks(s, ids)), 10000);
  }
  function setParam(name: string, value: string, replace = false) {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace },
    );
    setSelected([]);
  }
  function clearFilters() {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      for (const name of ['type', 'group', 'assignment', 'status', 'favorite', 'q']) next.delete(name);
      return next;
    });
    setSelected([]);
  }
  if (catalogId && !catalog)
    return (
      <EmptyState
        title="Каталог не найден"
        description="Возможно, он был удалён. Работы остаются в библиотеке."
        action={
          <Link className="button primary" to="/library">
            Все работы
          </Link>
        }
      />
    );
  const title = catalog?.name || 'Все работы';
  const filterCount = [type, group, assignment, status, favorites].filter(Boolean).length;
  return (
    <div className="page library-page">
      {catalog && <CatalogBreadcrumbs catalogId={catalog.id} />}
      <PageHeader
        title={title}
        description={catalog ? 'Учебные материалы этого каталога.' : 'Личная библиотека · только владелец.'}
        actions={catalog ? <CatalogMenu catalog={catalog} heading /> : undefined}
      />
      <div className="toolbar">
        <SearchField
          value={query}
          onChange={(value) => setParam('q', value, true)}
          label="Поиск работ"
          placeholder="Поиск по названию, ученику, группе…"
        />
        <select aria-label="Группа работ" value={group} onChange={(e) => setParam('group', e.target.value)}>
          <option value="">Все группы</option>
          {state.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <Button onClick={() => setFilters(true)} icon={<SlidersHorizontal size={15} />}>
          Фильтры
          {filterCount > 0 && <span className="nav-count">{filterCount}</span>}
        </Button>
        <Link to={catalog ? `/add?catalog=${catalog.id}` : '/add'} className="button primary">
          <Plus size={16} />
          Добавить
        </Link>
      </div>
      <div className="library-meta">
        <span>
          {works.length} {works.length === 1 ? 'работа' : 'работ'}
          {query && ` · «${query}»`}
        </span>
        <div className="actions">
          <select
            aria-label="Сортировка работ"
            value={sort}
            onChange={(e) => setParam('sort', e.target.value)}
            style={{ width: 'auto', fontSize: 12, minHeight: 38, padding: '8px 26px 8px 10px' }}
          >
            <option value="default">По умолчанию</option>
            <option value="new">Сначала новые</option>
            <option value="old">Сначала старые</option>
            <option value="title">По названию</option>
          </select>
          <div className="segmented" role="group" aria-label="Вид библиотеки">
            <button
              aria-label="Плитка"
              aria-pressed={view === 'grid'}
              className={view === 'grid' ? 'active' : ''}
              onClick={() => setParam('view', '')}
            >
              <Grid2X2 size={15} />
            </button>
            <button
              aria-label="Список"
              aria-pressed={view === 'list'}
              className={view === 'list' ? 'active' : ''}
              onClick={() => setParam('view', 'list')}
            >
              <List size={16} />
            </button>
          </div>
          <Button
            variant="ghost"
            onClick={() => setSelected(visibleSelected.length === works.length ? [] : works.map((w) => w.id))}
            disabled={!works.length}
          >
            {visibleSelected.length === works.length && works.length ? 'Снять выбор' : 'Выбрать всё'}
          </Button>
        </div>
      </div>
      {(filterCount > 0 || query) && (
        <div className="filter-chips">
          {[
            { key: 'type', value: type, label: typeLabels[type as WorkType], name: 'типа' },
            {
              key: 'group',
              value: group,
              label: state.groups.find((item) => item.id === group)?.name,
              name: 'группы',
            },
            {
              key: 'assignment',
              value: assignment,
              label: state.assignments.find((item) => item.id === assignment)?.title,
              name: 'задания',
            },
            { key: 'status', value: status, label: statusLabels[status as WorkStatus], name: 'статуса' },
            { key: 'favorite', value: favorites ? '1' : '', label: 'Избранное', name: 'избранного' },
          ]
            .filter((item) => item.value)
            .map((item) => (
              <span className="filter-chip" key={item.key}>
                {item.label || item.value}
                <button aria-label={`Снять фильтр ${item.name}`} onClick={() => setParam(item.key, '')}>
                  <X size={12} />
                </button>
              </span>
            ))}
          <Button variant="ghost" onClick={clearFilters}>
            Сбросить фильтры
          </Button>
        </div>
      )}
      {visibleSelected.length > 0 && (
        <div className="bulk-bar">
          <span>Выбрано: {visibleSelected.length}</span>
          <div className="actions">
            <Button onClick={() => setMoveIds(visibleSelected)} icon={<FolderInput size={14} />}>
              Переместить
            </Button>
            <Button
              onClick={() => {
                mutate((s) => {
                  for (const w of s.works) if (visibleSelected.includes(w.id)) w.updatesAllowed = false;
                });
                notify('Обновления выбранных работ закрыты.');
                setSelected([]);
              }}
            >
              Закрыть обновления
            </Button>
            <Button
              variant="danger"
              onClick={() => setDeleteIds(visibleSelected)}
              icon={<Trash2 size={14} />}
            >
              Удалить
            </Button>
            <Button
              variant="ghost"
              aria-label="Снять выделение"
              onClick={() => setSelected([])}
              icon={<X size={15} />}
            />
          </div>
        </div>
      )}
      {catalog && state.catalogs.filter((c) => c.parentId === catalog.id).length > 0 && (
        <div className="actions" style={{ marginBottom: 24 }}>
          {state.catalogs
            .filter((c) => c.parentId === catalog.id)
            .map((c) => (
              <Link className="button" to={`/catalog/${c.id}`} key={c.id}>
                <Folder size={15} />
                {c.name}
              </Link>
            ))}
        </div>
      )}
      {!works.length ? (
        <EmptyState
          title={
            query || group || type || assignment || status
              ? 'Ничего не найдено'
              : favorites
                ? 'В избранном пока нет работ'
                : catalog
                  ? 'В каталоге пока нет работ'
                  : 'В библиотеке пока нет работ'
          }
          description={
            query || group || type || assignment || status
              ? 'Измените запрос или сбросьте фильтры.'
              : 'Добавьте работу или перенесите её из общей библиотеки.'
          }
          action={
            <Link to={catalog ? `/add?catalog=${catalog.id}` : '/add'} className="button primary">
              <Plus size={15} />
              Добавить работу
            </Link>
          }
        />
      ) : view === 'grid' ? (
        <div className="work-grid">
          {works.map((w) => (
            <WorkCard
              key={w.id}
              work={w}
              selected={visibleSelected.includes(w.id)}
              onSelect={() => toggle(w.id)}
              onQr={() => setQr(w)}
              onDelete={() => setDeleteIds([w.id])}
              onMove={() => setMoveIds([w.id])}
            />
          ))}
        </div>
      ) : (
        <Table label="Все работы списком">
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="Выбрать все работы"
                  ref={(element) => {
                    if (element)
                      element.indeterminate =
                        visibleSelected.length > 0 && visibleSelected.length < works.length;
                  }}
                  checked={!!works.length && visibleSelected.length === works.length}
                  onChange={() =>
                    setSelected(visibleSelected.length === works.length ? [] : works.map((w) => w.id))
                  }
                />
              </th>
              <th>Работа / автор</th>
              <th>Группа</th>
              <th>Обновление</th>
              <th>Статус</th>
              <th>Номер</th>
              <th>
                <span className="visually-hidden">Действия</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {works.map((w) => (
              <tr key={w.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Выбрать: ${w.title}`}
                    checked={visibleSelected.includes(w.id)}
                    onChange={() => toggle(w.id)}
                  />
                </td>
                <td>
                  <Link to={`/work/${w.id}`} className="work-table-title">
                    <span className="file-type-mark">{typeLabels[w.type].slice(0, 4).toUpperCase()}</span>
                    <div>
                      <strong>{w.title}</strong>
                      <small>
                        {w.authors.map((id) => state.students.find((s) => s.id === id)?.name).join(', ')}
                      </small>
                    </div>
                  </Link>
                </td>
                <td>{state.groups.find((g) => g.id === w.groupId)?.name}</td>
                <td className="nowrap">{formatDate(w.updatedAt)}</td>
                <td>
                  <Status status={w.status} />
                </td>
                <td>{w.number}</td>
                <td>
                  <div className="cell-actions">
                    <Link className="text-link" to={`/work/${w.id}`}>
                      Открыть
                      <ArrowUpRight size={13} />
                    </Link>
                    <Dropdown label={`Действия: ${w.title}`} trigger={<MoreHorizontal size={16} />}>
                      <button onClick={() => setMoveIds([w.id])}>В каталог</button>
                      <button onClick={() => setDeleteIds([w.id])} className="text-danger">
                        В корзину
                      </button>
                    </Dropdown>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {filters && (
        <LibraryFilters
          initial={{ type, group, assignment, status, favorite: favorites }}
          onClose={() => setFilters(false)}
          onApply={(values) => {
            setSearchParams((previous) => {
              const next = new URLSearchParams(previous);
              for (const [key, value] of Object.entries(values)) {
                if (value) next.set(key, value === true ? '1' : String(value));
                else next.delete(key);
              }
              return next;
            });
            setSelected([]);
            setFilters(false);
          }}
        />
      )}
      {deleteIds.length > 0 && (
        <Confirm
          title={`Удалить ${deleteIds.length === 1 ? 'работу' : `${deleteIds.length} работы`}?`}
          description="Работы будут перемещены в корзину. Их можно восстановить; автоматической очистки нет."
          danger
          confirm="В корзину"
          onClose={() => setDeleteIds([])}
          onConfirm={deleteSelected}
        />
      )}
      {moveIds.length > 0 && <MoveDialog ids={moveIds} onClose={() => setMoveIds([])} />}{' '}
      {qr && <QrDialog work={qr} onClose={() => setQr(null)} />}
    </div>
  );
}

export function CatalogsPage() {
  const { state } = useStore();
  const [create, setCreate] = useState(false);
  return (
    <div className="page">
      <PageHeader
        title="Каталоги"
        description="Соберите учебные материалы так, как удобно вам."
        actions={
          <Button variant="primary" onClick={() => setCreate(true)} icon={<Plus size={16} />}>
            Создать каталог
          </Button>
        }
      />
      {!state.catalogs.length ? (
        <EmptyState
          title="Создайте первый каталог"
          description="Например, по предмету или учебной группе. Каталоги могут быть вложенными."
          action={
            <Button variant="primary" onClick={() => setCreate(true)} icon={<Plus size={15} />}>
              Создать каталог
            </Button>
          }
        />
      ) : (
        <div className="catalog-grid">
          {state.catalogs
            .filter((c) => !c.parentId || !state.catalogs.some((parent) => parent.id === c.parentId))
            .map((c) => (
              <article className="catalog-card" key={c.id}>
                <div className="catalog-icon">
                  <Folder size={19} />
                </div>
                <h2>{c.name}</h2>
                <CatalogMenu catalog={c} />
                <p>
                  {state.works.filter((w) => w.catalogId === c.id && !w.deletedAt).length} работ
                  {c.parentId
                    ? ` · ${state.catalogs.find((x) => x.id === c.parentId)?.name || 'Корень'}`
                    : ''}
                </p>
                <Link className="text-link" to={`/catalog/${c.id}`}>
                  Открыть каталог
                  <ArrowUpRight size={14} />
                </Link>
              </article>
            ))}
        </div>
      )}
      {create && <CatalogDialog onClose={() => setCreate(false)} />}
    </div>
  );
}
