import { useId, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderInput,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useStore } from '../data/store';
import {
  catalogOptions,
  catalogPath,
  createCatalog,
  descendantIds,
  moveCatalog,
  removeCatalog,
  renameCatalog,
  restoreCatalog,
  type Catalog,
} from '../data/catalogs';
import { Button, Confirm, Dropdown, Field, Modal } from './ui';

export function CatalogDialog({
  onClose,
  parentId = '',
  catalog,
  mode = 'create',
}: {
  onClose: () => void;
  parentId?: string;
  catalog?: Catalog;
  mode?: 'create' | 'rename' | 'move';
}) {
  const { state, mutate, notify } = useStore();
  const [name, setName] = useState(catalog?.name || '');
  const [parent, setParent] = useState(catalog ? catalog.parentId : parentId);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const excluded = catalog && mode === 'move' ? descendantIds(state.catalogs, catalog.id) : new Set<string>();
  const title =
    mode === 'rename' ? 'Переименовать каталог' : mode === 'move' ? 'Переместить каталог' : 'Создать каталог';
  function submit(event: React.FormEvent) {
    event.preventDefault();
    let result = catalog?.id || '';
    let message = '';
    const success = mutate((draft) => {
      try {
        if (mode === 'rename' && catalog) renameCatalog(draft, catalog.id, name);
        else if (mode === 'move' && catalog) moveCatalog(draft, catalog.id, parent);
        else result = createCatalog(draft, name, parent);
      } catch (reason) {
        message = reason instanceof Error ? reason.message : 'Не удалось сохранить каталог.';
        throw reason;
      }
    });
    if (!success) {
      setError(message);
      return;
    }
    notify(
      mode === 'rename'
        ? 'Каталог переименован.'
        : mode === 'move'
          ? 'Каталог перемещён.'
          : 'Каталог создан.',
    );
    onClose();
    if (mode === 'create') navigate(`/catalog/${result}`);
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit}>
        {mode === 'create' && <p className="muted">Объедините работы по предмету, группе или проекту.</p>}
        {mode !== 'move' && (
          <Field label="Название каталога" error={error}>
            <input
              autoFocus
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError('');
              }}
              maxLength={80}
              placeholder="Например, История"
              required
            />
          </Field>
        )}
        {mode !== 'rename' && (
          <Field label="Расположение" error={mode === 'move' ? error : undefined}>
            <select
              value={parent}
              onChange={(event) => {
                setParent(event.target.value);
                setError('');
              }}
            >
              <option value="">В корне библиотеки</option>
              {catalogOptions(state.catalogs)
                .filter(({ catalog: item }) => !excluded.has(item.id))
                .map(({ catalog: item, path }) => (
                  <option key={item.id} value={item.id}>
                    {path}
                  </option>
                ))}
            </select>
          </Field>
        )}
        <div className="modal-actions">
          <Button type="button" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" variant="primary">
            {mode === 'create' ? 'Создать каталог' : mode === 'rename' ? 'Сохранить' : 'Переместить'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function CatalogMenu({ catalog, heading = false }: { catalog: Catalog; heading?: boolean }) {
  const { mutate, notify } = useStore();
  const [action, setAction] = useState<'create' | 'rename' | 'move' | 'delete' | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <>
      <Dropdown
        label={heading ? 'Действия с каталогом' : `Действия с каталогом: ${catalog.name}`}
        trigger={
          heading ? (
            <>
              Действия с каталогом
              <ChevronDown size={14} />
            </>
          ) : (
            <MoreHorizontal size={16} />
          )
        }
      >
        <button onClick={() => setAction('create')}>
          <FolderPlus size={15} />
          Создать вложенный каталог
        </button>
        <button onClick={() => setAction('rename')}>
          <Pencil size={15} />
          Переименовать
        </button>
        <button onClick={() => setAction('move')}>
          <FolderInput size={15} />
          Переместить каталог
        </button>
        <button
          className="text-danger"
          onClick={() => {
            setDeleteError('');
            setAction('delete');
          }}
        >
          <Trash2 size={15} />
          Удалить каталог
        </button>
      </Dropdown>
      {action && action !== 'delete' && (
        <CatalogDialog
          key={action}
          mode={action}
          catalog={action === 'create' ? undefined : catalog}
          parentId={catalog.id}
          onClose={() => setAction(null)}
        />
      )}
      {action === 'delete' && (
        <Confirm
          title="Удалить каталог?"
          description={`Каталог «${catalog.name}» будет удалён. Работы останутся в разделе «Все работы». Вложенные каталоги будут перемещены в корень.`}
          danger
          confirm="Удалить каталог"
          onClose={() => setAction(null)}
          onConfirm={() => {
            let snapshot: ReturnType<typeof removeCatalog> | undefined;
            if (
              !mutate((draft) => {
                try {
                  snapshot = removeCatalog(draft, catalog.id);
                } catch (reason) {
                  setDeleteError(reason instanceof Error ? reason.message : 'Не удалось удалить каталог.');
                  throw reason;
                }
              })
            )
              return;
            setAction(null);
            notify(
              'Каталог удалён, работы сохранены.',
              () => mutate((draft) => restoreCatalog(draft, snapshot!)),
              10000,
            );
            if (location.pathname === `/catalog/${catalog.id}`) navigate('/library');
          }}
        >
          {deleteError && (
            <p role="alert" className="field-error">
              {deleteError}
            </p>
          )}
        </Confirm>
      )}
    </>
  );
}

export function CatalogTree({ onNavigate }: { onNavigate?: () => void }) {
  const { state, mutate } = useStore();
  const location = useLocation();
  const options = catalogOptions(state.catalogs);
  const treeId = useId();
  const expanded = new Set(state.navigation.expandedCatalogIds);
  function toggle(catalogId: string, value = !expanded.has(catalogId)) {
    mutate((draft) => {
      draft.navigation.expandedCatalogIds = value
        ? [...new Set([...draft.navigation.expandedCatalogIds, catalogId])]
        : draft.navigation.expandedCatalogIds.filter((item) => item !== catalogId);
    });
  }
  function key(event: KeyboardEvent<HTMLDivElement>, catalog: Catalog, hasChildren: boolean) {
    if (event.target !== event.currentTarget.querySelector('a')) return;
    if (event.key === 'ArrowRight' && hasChildren) {
      event.preventDefault();
      toggle(catalog.id, true);
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (expanded.has(catalog.id)) toggle(catalog.id, false);
      else if (catalog.parentId)
        event.currentTarget
          .closest('.catalog-tree')
          ?.querySelector<HTMLAnchorElement>(`a[data-catalog-id="${CSS.escape(catalog.parentId)}"]`)
          ?.focus();
    }
    if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') {
      event.preventDefault();
      event.currentTarget.querySelector<HTMLButtonElement>('.dropdown-trigger')?.click();
    }
  }
  function branch(option: ReturnType<typeof catalogOptions>[number]) {
    const { catalog, depth, path } = option;
    const children = options.filter(
      (item) => item.catalog.parentId === catalog.id && item.depth === depth + 1,
    );
    const active = location.pathname === `/catalog/${catalog.id}`;
    const childId = `${treeId}-${catalog.id}`;
    return (
      <li key={catalog.id} className="catalog-branch">
        <div
          className={`catalog-tree-item ${active ? 'active' : ''}`}
          style={{ '--catalog-depth': depth } as CSSProperties}
          data-depth={depth}
          onKeyDown={(event) => key(event, catalog, children.length > 0)}
          onContextMenu={(event) => {
            event.preventDefault();
            const trigger = event.currentTarget.querySelector<HTMLButtonElement>('.dropdown-trigger');
            if (trigger?.getAttribute('aria-expanded') !== 'true') trigger?.click();
          }}
        >
          {children.length ? (
            <button
              className="catalog-toggle"
              aria-label={`${expanded.has(catalog.id) ? 'Свернуть' : 'Раскрыть'} каталог: ${catalog.name}`}
              aria-expanded={expanded.has(catalog.id)}
              aria-controls={expanded.has(catalog.id) ? childId : undefined}
              onClick={() => toggle(catalog.id)}
            >
              {expanded.has(catalog.id) ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
          ) : (
            <span className="catalog-toggle-spacer" />
          )}
          <Link
            className="catalog-tree-link"
            to={`/catalog/${catalog.id}`}
            data-catalog-id={catalog.id}
            aria-current={active ? 'page' : undefined}
            title={path}
            onClick={onNavigate}
          >
            {children.length && expanded.has(catalog.id) ? <FolderOpen size={15} /> : <Folder size={15} />}
            <span>{catalog.name}</span>
          </Link>
          <CatalogMenu catalog={catalog} />
        </div>
        {!!children.length && expanded.has(catalog.id) && (
          <ul id={childId} className="catalog-children">
            {children.map(branch)}
          </ul>
        )}
      </li>
    );
  }
  return (
    <ul className="catalog-tree" aria-label="Пользовательские каталоги">
      {options.filter((item) => item.depth === 0).map(branch)}
    </ul>
  );
}

export function CatalogBreadcrumbs({ catalogId }: { catalogId: string }) {
  const { state } = useStore();
  const path = catalogPath(state.catalogs, catalogId);
  return (
    <nav className="catalog-breadcrumbs" aria-label="Расположение каталога">
      <Link to="/library">Все работы</Link>
      {path.map((catalog, index) => (
        <span key={catalog.id}>
          <ChevronRight size={12} />
          {index === path.length - 1 ? (
            <span aria-current="page">{catalog.name}</span>
          ) : (
            <Link to={`/catalog/${catalog.id}`}>{catalog.name}</Link>
          )}
        </span>
      ))}
    </nav>
  );
}
