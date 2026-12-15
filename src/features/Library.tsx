import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  ChevronDown,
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
import { formatDate, logEvent, restoreWorks, trashWorks } from '../data/operations';
import { type Work, type WorkType, typeLabels, workTypes } from '../data/schema';
import {
  Button,
  Confirm,
  Dropdown,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  SearchField,
  Table,
} from '../components/ui';
import { Cover } from '../components/Cover';
import { CatalogDialog } from '../components/Shell';
import { QrDialog } from './Work';

export function MoveDialog({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const { state, mutate, notify } = useStore();
  const [catalog, setCatalog] = useState('');
  return (
    <Modal title="Переместить в каталог" onClose={onClose}>
      <p>Выбрано работ: {ids.length}. Типы и версии файлов сохранятся.</p>
      <Field label="Каталог">
        <select value={catalog} onChange={(e) => setCatalog(e.target.value)}>
          <option value="">Без каталога</option>
          {state.catalogs.map((c) => (
            <option value={c.id} key={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="modal-actions">
        <Button onClick={onClose}>Отмена</Button>
        <Button
          variant="primary"
          onClick={() => {
            mutate((s) => {
              for (const w of s.works) if (ids.includes(w.id)) w.catalogId = catalog;
              logEvent(s, 'Работы перемещены', `Количество: ${ids.length}`);
            });
            notify('Работы перемещены.');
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
      <div className="card-body">
        <p className="card-meta">
          {typeLabels[work.type]} · {formatDate(work.updatedAt)}
        </p>
        <Link className="card-title" to={`/work/${work.id}`} title={work.title}>
          {work.title}
        </Link>
        <p className="card-author">{author}</p>
      </div>
      <div className="card-footer">
        <div className="actions">
          <Link
            className="text-link"
            to={work.type === 'site' && work.trustedDemo ? `/view/${work.id}` : `/work/${work.id}`}
          >
            {work.type === 'site'
              ? 'Открыть сайт'
              : work.type === 'article'
                ? 'Читать статью'
                : work.type === 'presentation' || work.type === 'image'
                  ? 'Посмотреть'
                  : 'Открыть файл'}
            <ArrowUpRight size={12} />
          </Link>
          {work.type === 'site' && work.trustedDemo && (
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
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [assignment, setAssignment] = useState('');
  const [sort, setSort] = useState('default');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [selected, setSelected] = useState<string[]>([]);
  const [filters, setFilters] = useState(false);
  const [qr, setQr] = useState<Work | null>(null);
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const [moveIds, setMoveIds] = useState<string[]>([]);
  const [newCatalog, setNewCatalog] = useState(false);
  const [editCatalog, setEditCatalog] = useState(false);
  const [catalogName, setCatalogName] = useState('');
  const [removeCatalog, setRemoveCatalog] = useState(false);
  const type = searchParams.get('type') || '';
  const favorites = searchParams.get('favorite') === '1';
  const catalog = state.catalogs.find((c) => c.id === catalogId);
  const navigate = useNavigate();
  const works = useMemo(
    () =>
      state.works
        .filter(
          (w) =>
            !w.deletedAt &&
            ['ready', 'draft', 'rejected'].includes(w.status) &&
            (!catalogId || w.catalogId === catalogId) &&
            (!favorites || w.favorite) &&
            (!type ||
              (type === 'document'
                ? ['document', 'pdf', 'article'].includes(w.type)
                : type === 'application'
                  ? ['application', 'game'].includes(w.type)
                  : type === 'other'
                    ? ['archive', 'link', 'other', 'image'].includes(w.type)
                    : w.type === type)) &&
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
    [state, catalogId, favorites, type, group, assignment, query, sort],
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
  function setType(next: string) {
    setSearchParams((p) => {
      if (next) p.set('type', next);
      else p.delete('type');
      return p;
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
  const title =
    catalog?.name ||
    (favorites
      ? 'Избранное'
      : type
        ? {
            site: 'Сайты',
            document: 'Документы',
            presentation: 'Презентации',
            application: 'Игры и программы',
            other: 'Другие файлы',
          }[type] || 'Все работы'
        : 'Все работы');
  return (
    <div className="page">
      <PageHeader
        title={title}
        description={catalog ? 'Учебные материалы этого каталога.' : 'Личная библиотека · только владелец.'}
        back={catalog ? { to: '/catalogs', label: 'Каталоги' } : undefined}
        actions={
          catalog ? (
            <Dropdown
              label="Действия с каталогом"
              trigger={
                <>
                  Управление каталогом
                  <ChevronDown size={14} />
                </>
              }
            >
              <button
                onClick={() => {
                  setCatalogName(catalog.name);
                  setEditCatalog(true);
                }}
              >
                Переименовать
              </button>
              <button onClick={() => setNewCatalog(true)}>Создать вложенный каталог</button>
              <button className="text-danger" onClick={() => setRemoveCatalog(true)}>
                Удалить каталог
              </button>
            </Dropdown>
          ) : undefined
        }
      />
      <div className="toolbar">
        <SearchField
          value={query}
          onChange={setQuery}
          label="Поиск работ"
          placeholder="Поиск по названию, ученику, группе…"
        />
        <select aria-label="Группа работ" value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">Все группы</option>
          {state.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <Button onClick={() => setFilters(true)} icon={<SlidersHorizontal size={15} />}>
          Фильтры
          {(type || assignment) && <span className="nav-count">{Number(!!type) + Number(!!assignment)}</span>}
        </Button>
        <Link to="/add" className="button primary">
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
            onChange={(e) => setSort(e.target.value)}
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
              onClick={() => setView('grid')}
            >
              <Grid2X2 size={15} />
            </button>
            <button
              aria-label="Список"
              aria-pressed={view === 'list'}
              className={view === 'list' ? 'active' : ''}
              onClick={() => setView('list')}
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
      {(type || assignment || query || group) && (
        <div className="actions" style={{ marginBottom: 20 }}>
          {type && (
            <span className="filter-chip">
              {typeLabels[type as WorkType] || title}
              <button aria-label="Снять фильтр типа" onClick={() => setType('')}>
                <X size={12} />
              </button>
            </span>
          )}
          <Button
            variant="ghost"
            onClick={() => {
              setQuery('');
              setGroup('');
              setAssignment('');
              setType('');
            }}
          >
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
            query || group || type || assignment
              ? 'Ничего не найдено'
              : favorites
                ? 'В избранном пока нет работ'
                : catalog
                  ? 'В каталоге пока нет работ'
                  : 'В библиотеке пока нет работ'
          }
          description={
            query || group || type || assignment
              ? 'Измените запрос или сбросьте фильтры.'
              : 'Добавьте работу или перенесите её из общей библиотеки.'
          }
          action={
            <Link to="/add" className="button primary">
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
                  checked={!!works.length && visibleSelected.length === works.length}
                  onChange={() =>
                    setSelected(visibleSelected.length === works.length ? [] : works.map((w) => w.id))
                  }
                />
              </th>
              <th>Работа / автор</th>
              <th>Группа</th>
              <th>Обновление</th>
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
        <Modal title="Фильтры библиотеки" onClose={() => setFilters(false)}>
          <Field label="Тип работы">
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">Все типы</option>
              {workTypes.map((t) => (
                <option key={t} value={t}>
                  {typeLabels[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Задание">
            <select value={assignment} onChange={(e) => setAssignment(e.target.value)}>
              <option value="">Все задания</option>
              {state.assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </Field>
          <div className="modal-actions">
            <Button
              onClick={() => {
                setType('');
                setAssignment('');
                setGroup('');
              }}
            >
              Сбросить
            </Button>
            <Button variant="primary" onClick={() => setFilters(false)}>
              Показать работы
            </Button>
          </div>
        </Modal>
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
      {newCatalog && <CatalogDialog parentId={catalogId} onClose={() => setNewCatalog(false)} />}{' '}
      {editCatalog && catalog && (
        <Modal title="Переименовать каталог" onClose={() => setEditCatalog(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!catalogName.trim()) return;
              if (
                state.catalogs.some(
                  (c) =>
                    c.id !== catalog.id &&
                    c.parentId === catalog.parentId &&
                    c.name.toLowerCase() === catalogName.trim().toLowerCase(),
                )
              ) {
                notify('Каталог с таким названием уже существует.');
                return;
              }
              mutate((s) => {
                const c = s.catalogs.find((c) => c.id === catalog.id);
                if (c) c.name = catalogName.trim();
              });
              setEditCatalog(false);
              notify('Каталог переименован.');
            }}
          >
            <Field label="Название каталога">
              <input
                required
                maxLength={80}
                value={catalogName}
                onChange={(e) => setCatalogName(e.target.value)}
              />
            </Field>
            <div className="modal-actions">
              <Button type="button" onClick={() => setEditCatalog(false)}>
                Отмена
              </Button>
              <Button type="submit" variant="primary">
                Сохранить
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {removeCatalog && catalog && (
        <Confirm
          title="Удалить каталог?"
          description="Работы останутся в разделе «Все работы». Вложенные каталоги будут перемещены в корень."
          danger
          confirm="Удалить каталог"
          onClose={() => setRemoveCatalog(false)}
          onConfirm={() => {
            mutate((s) => {
              s.catalogs = s.catalogs.filter((c) => c.id !== catalog.id);
              for (const c of s.catalogs) if (c.parentId === catalog.id) c.parentId = '';
              for (const w of s.works) if (w.catalogId === catalog.id) w.catalogId = '';
              for (const a of s.assignments) if (a.catalogId === catalog.id) a.catalogId = '';
            });
            notify('Каталог удалён, работы сохранены.');
            setRemoveCatalog(false);
            navigate('/catalogs');
          }}
        />
      )}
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
          {state.catalogs.map((c) => (
            <article className="catalog-card" key={c.id}>
              <div className="catalog-icon">
                <Folder size={19} />
              </div>
              <h2>{c.name}</h2>
              <p>
                {state.works.filter((w) => w.catalogId === c.id && !w.deletedAt).length} работ
                {c.parentId ? ` · ${state.catalogs.find((x) => x.id === c.parentId)?.name || 'Корень'}` : ''}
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
