import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  FolderInput,
  Image as ImageIcon,
  MoreHorizontal,
  Pencil,
  Play,
  QrCode,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { useStore } from '../data/store';
import {
  approveWorks,
  downloadText,
  formatBytes,
  formatDate,
  formatDateTime,
  id,
  logEvent,
  restoreWorks,
  trashWorks,
} from '../data/operations';
import { copyText, localLink } from '../data/clipboard';
import { type Work, typeLabels, workTypes } from '../data/schema';
import {
  Button,
  Confirm,
  Dropdown,
  EmptyState,
  Field,
  Modal,
  Notice,
  PageHeader,
  Status,
  Table,
} from '../components/ui';
import { Cover } from '../components/Cover';
import { MoveDialog } from './Library';
import { duplicateWorks, mergeDuplicateWorks, undoMerge } from '../data/versions';
import { parseArticle, type ArticleInline } from '../data/article';

export function QrDialog({ work, onClose }: { work: Work; onClose: () => void }) {
  const href = localLink(`/view/${work.id}`);
  return (
    <Modal title="QR-код" onClose={onClose} className="qr-modal">
      <div className="qr-content">
        <QRCodeSVG value={href} size={224} level="M" marginSize={4} title={`Открыть ${work.title}`} />
        <p className="helper">Встроенный пример · демо</p>
      </div>
    </Modal>
  );
}

function InlineText({ nodes }: { nodes: ArticleInline[] }) {
  return (
    <>
      {nodes.map((node, index) => {
        if (node.kind === 'text') return node.text;
        if (node.kind === 'bold')
          return (
            <strong key={index}>
              <InlineText nodes={node.children} />
            </strong>
          );
        if (node.kind === 'italic')
          return (
            <em key={index}>
              <InlineText nodes={node.children} />
            </em>
          );
        if (node.kind === 'underline')
          return (
            <u key={index}>
              <InlineText nodes={node.children} />
            </u>
          );
        if (node.kind === 'link')
          return (
            <a key={index} href={node.href} target="_blank" rel="noopener noreferrer">
              <InlineText nodes={node.children} />
            </a>
          );
        return null;
      })}
    </>
  );
}
function ArticleText({ content }: { content: string }) {
  return (
    <div className="reading-sheet">
      {parseArticle(content).map((block, index) => {
        if (block.kind === 'heading')
          return (
            <h2 key={index}>
              <InlineText nodes={block.children} />
            </h2>
          );
        if (block.kind === 'list')
          return (
            <ul key={index}>
              {block.items.map((item, i) => (
                <li key={i}>
                  <InlineText nodes={item} />
                </li>
              ))}
            </ul>
          );
        if (block.kind === 'image')
          return (
            <figure className="article-image-placeholder" key={index}>
              <div role="img" aria-label={block.image.alt || block.image.name}>
                <ImageIcon size={28} />
                <strong>{block.image.alt || block.image.name}</strong>
              </div>
              <figcaption>
                {block.image.name} · {formatBytes(block.image.size)}. Демо: сохранены сведения об изображении.
              </figcaption>
            </figure>
          );
        return (
          <p key={index} style={{ minHeight: 16, marginBottom: 8 }}>
            <InlineText nodes={block.children} />
          </p>
        );
      })}
    </div>
  );
}

export function WorkPage() {
  const { id: workId } = useParams();
  const { state, mutate, notify } = useStore();
  const work = state.works.find((w) => w.id === workId && !w.deletedAt);
  const navigate = useNavigate();
  const [qr, setQr] = useState(false);
  const [moving, setMoving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [commenting, setCommenting] = useState(false);
  const [members, setMembers] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', type: 'site', comment: '' });
  if (!work)
    return (
      <EmptyState
        title="Работа не найдена"
        description="Она могла быть перемещена в корзину или удалена."
        action={
          <Link className="button primary" to="/library">
            К библиотеке
          </Link>
        }
      />
    );
  const current = work.versions.find((v) => v.id === work.activeVersion) || work.versions[0];
  const group = state.groups.find((g) => g.id === work.groupId);
  const authors = work.authors.map((id) => state.students.find((s) => s.id === id)).filter(Boolean);
  const canOpen = work.trustedDemo && work.status !== 'blocked' && current.status === 'ready';
  const pendingVersion = work.versions.some(
    (v) => v.id !== work.activeVersion && ['checking', 'pending'].includes(v.status),
  );
  function favorite() {
    mutate((s) => {
      const w = s.works.find((w) => w.id === workId);
      if (w) w.favorite = !w.favorite;
    });
    notify(work!.favorite ? 'Работа удалена из избранного.' : 'Работа добавлена в избранное.');
  }
  function download() {
    downloadText(
      `${work!.number}-demo.txt`,
      `ARHIV · ДЕМОНСТРАЦИЯ\n${work!.title}\n${work!.number}\nВерсия: ${current.number}\nТип: ${typeLabels[work!.type]}\n\n${work!.description}\n\nЭто безопасное текстовое описание демонстрационной работы. Исходные пользовательские файлы в демо не сохраняются.\n`,
    );
    notify('Скачано демонстрационное описание. Исходные файлы в демо не хранятся.');
  }
  return (
    <div className="page">
      <PageHeader
        title={work.title}
        description={`${typeLabels[work.type]} · ${group?.name || 'Без группы'} · ${work.number} · ${authors.length} участн.`}
        back={{
          to: work.catalogId ? `/catalog/${work.catalogId}` : '/library',
          label: work.catalogId
            ? state.catalogs.find((c) => c.id === work.catalogId)?.name || 'Все работы'
            : 'Все работы',
        }}
        actions={
          <>
            {work.status === 'draft' && (
              <Button
                variant="primary"
                onClick={() => {
                  if (
                    mutate((s) => {
                      const w = s.works.find((item) => item.id === work.id);
                      if (w) {
                        w.versions.at(-1)!.status = 'pending';
                        approveWorks(s, [w.id]);
                      }
                    })
                  )
                    notify('Черновик опубликован в демобиблиотеке. Реальной проверки не было.');
                }}
              >
                Опубликовать · демо
              </Button>
            )}
            {work.type === 'site' && canOpen ? (
              <>
                <Link className="button primary" to={`/view/${work.id}`}>
                  Открыть сайт
                  <ArrowUpRight size={14} />
                </Link>
                <Button
                  aria-label="Показать QR-код"
                  onClick={() => setQr(true)}
                  icon={<QrCode size={17} />}
                />
              </>
            ) : work.type === 'application' && canOpen ? (
              <Link className="button primary" to={`/runtime/start/${work.id}`}>
                <Play size={15} />
                Запустить демонстрацию
              </Link>
            ) : null}
            <Dropdown label="Действия с работой" trigger={<MoreHorizontal size={19} />}>
              <button
                onClick={() => {
                  setForm({
                    title: work.title,
                    description: work.description,
                    type: work.type,
                    comment: work.comment,
                  });
                  setEditing(true);
                }}
              >
                Редактировать сведения
              </button>
              <button onClick={download}>Скачать демо-описание</button>
              <button onClick={() => setMoving(true)}>Переместить</button>
              <button className="text-danger" onClick={() => setDeleting(true)}>
                В корзину
              </button>
            </Dropdown>
          </>
        }
      />
      {pendingVersion && (
        <Notice title="Новая версия ожидает проверки">
          До её одобрения на сайте и по QR-коду открывается предыдущая одобренная версия.{' '}
          <Link className="text-link" to="/inbox">
            Перейти во входящие
          </Link>
        </Notice>
      )}
      <div className="work-detail-grid">
        <div>
          {work.type === 'article' ? (
            <div className="preview-browser">
              <ArticleText content={work.content || work.description} />
            </div>
          ) : work.trustedDemo ? (
            <div className="preview-browser">
              <div className="preview-browser-bar">
                <i />
                <i />
                <i />
                <span>Предпросмотр · демонстрационный материал</span>
              </div>
              <Cover work={work} large />
            </div>
          ) : (
            <div className="panel">
              <div className="file-type-mark" style={{ width: 64, height: 64, marginBottom: 20 }}>
                {typeLabels[work.type].slice(0, 6)}
              </div>
              <h2>{current.file?.name || work.title}</h2>
              <Notice title="Файл хранится только как сведения">
                В демоверсии содержимое выбранного файла не сохраняется и не открывается. HTML, JavaScript,
                SVG, архивы и программы не исполняются.
              </Notice>
            </div>
          )}
          {work.type === 'game' && (
            <Notice title="Запуск недоступен">
              Для игр в этой демонстрации нет среды исполнения. Доступны сведения и безопасное текстовое
              описание.
            </Notice>
          )}
          {work.type === 'link' && (
            <Notice title="Внешняя ссылка · демонстрация">
              <span className="break-word">{work.url}</span>
              <p>Удалённый сайт не загружается. Ссылка хранится только как текст.</p>
              <Button
                variant="ghost"
                onClick={async () =>
                  notify((await copyText(work.url)) ? 'Адрес скопирован.' : 'Не удалось скопировать адрес.')
                }
              >
                Скопировать адрес
              </Button>
            </Notice>
          )}
          {['presentation', 'image', 'pdf', 'document'].includes(work.type) && work.trustedDemo && (
            <div className="actions">
              <Link className="button" to={`/view/${work.id}`}>
                Открыть просмотр
                <ArrowUpRight size={14} />
              </Link>
              <Button onClick={download} icon={<ArrowDownToLine size={14} />}>
                Скачать демо-описание
              </Button>
            </div>
          )}
          <section className="description-block">
            <h2 style={{ fontSize: 18 }}>Описание и комментарии владельца</h2>
            <p>{work.description || 'Описание пока не добавлено.'}</p>
            {work.comment && <Notice title="Комментарий владельца">{work.comment}</Notice>}
          </section>
          <div className="actions">
            <Button onClick={() => setMembers(true)} icon={<Users size={15} />}>
              Участники
            </Button>
            <Button
              onClick={favorite}
              icon={<Star size={15} fill={work.favorite ? 'currentColor' : 'none'} />}
            >
              {work.favorite ? 'В избранном' : 'В избранное'}
            </Button>
            <Button onClick={() => setMoving(true)} icon={<FolderInput size={15} />}>
              В каталог
            </Button>
            <Button
              onClick={() => {
                setForm({
                  title: work.title,
                  description: work.description,
                  type: work.type,
                  comment: work.comment,
                });
                setCommenting(true);
              }}
              icon={<Pencil size={14} />}
            >
              Комментарий
            </Button>
            <Button variant="danger" onClick={() => setDeleting(true)}>
              Удалить
            </Button>
          </div>
        </div>
        <aside className="panel detail-info">
          <h2>О работе · {work.number}</h2>
          <Status status={current.status} />
          <dl>
            <dt>Участники</dt>
            <dd>
              {authors.map((s) => (
                <div key={s!.id}>
                  <Link className="text-link" to={`/students/${s!.id}`}>
                    {s!.name}
                  </Link>
                </div>
              ))}
            </dd>
            <dt>Группа</dt>
            <dd>{group?.name || 'Без группы'}</dd>
            <dt>Первая сдача</dt>
            <dd>{formatDate(work.createdAt, true)}</dd>
            <dt>Последнее обновление</dt>
            <dd>{formatDate(work.updatedAt, true)}</dd>
            <dt>Тип и размер</dt>
            <dd>
              {typeLabels[work.type]}
              {current.file ? ` · ${formatBytes(current.file.size)}` : ''}
            </dd>
            <dt>Версии</dt>
            <dd>
              {work.versions.length} · версия {current.number} основная
            </dd>
            <dt>Обновления</dt>
            <dd>
              {work.updatesAllowed
                ? work.updatePolicy === 'all'
                  ? 'Разрешены всем участникам'
                  : 'Только создатель'
                : 'Закрыты'}
            </dd>
            <dt>Каталог</dt>
            <dd>{state.catalogs.find((c) => c.id === work.catalogId)?.name || 'Без каталога'}</dd>
          </dl>
          <div className="actions">
            <Link className="button" to={`/work/${work.id}/versions`}>
              Версии ({work.versions.length})
            </Link>
            <Link className="button" to={`/work/${work.id}/access`}>
              Доступ
            </Link>
          </div>
          <Button className="full-button" onClick={download}>
            Скачать демо-описание
          </Button>
          <Link className="text-link" style={{ marginTop: 16 }} to={`/security/report/${work.id}`}>
            Отчёт проверки · демо
            <ArrowUpRight size={13} />
          </Link>
        </aside>
      </div>
      {qr && <QrDialog work={work} onClose={() => setQr(false)} />}{' '}
      {moving && <MoveDialog ids={[work.id]} onClose={() => setMoving(false)} />}{' '}
      {deleting && (
        <Confirm
          title="Удалить работу?"
          description="Работа попадёт в корзину. Её версии и сведения можно восстановить."
          danger
          confirm="В корзину"
          onClose={() => setDeleting(false)}
          onConfirm={() => {
            mutate((s) => trashWorks(s, [work.id]));
            notify('Работа перемещена в корзину.', () => mutate((s) => restoreWorks(s, [work.id])), 10000);
            navigate('/library');
          }}
        />
      )}
      {editing && (
        <Modal title="Редактировать сведения" onClose={() => setEditing(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!form.title.trim()) return;
              mutate((s) => {
                const w = s.works.find((w) => w.id === work.id);
                if (w) {
                  w.title = form.title.trim();
                  w.description = form.description;
                  w.type = form.type as Work['type'];
                }
                logEvent(s, 'Сведения о работе изменены', form.title, 'info', work.id);
              });
              notify('Изменения сохранены.');
              setEditing(false);
            }}
          >
            <Field label="Название работы">
              <input
                required
                maxLength={160}
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
            </Field>
            <Field label="Тип работы">
              <select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}>
                {workTypes.map((t) => (
                  <option key={t} value={t}>
                    {typeLabels[t]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Описание">
              <textarea
                maxLength={8000}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
            </Field>
            <div className="modal-actions">
              <Button type="button" onClick={() => setEditing(false)}>
                Отмена
              </Button>
              <Button variant="primary" type="submit">
                Сохранить
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {commenting && (
        <Modal title="Комментарий к работе" onClose={() => setCommenting(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              mutate((s) => {
                const w = s.works.find((w) => w.id === work.id);
                if (w) w.comment = form.comment;
              });
              notify('Комментарий сохранён.');
              setCommenting(false);
            }}
          >
            <Field label="Комментарий владельца">
              <textarea
                maxLength={8000}
                rows={5}
                value={form.comment}
                onChange={(e) => setForm((f) => ({ ...f, comment: e.target.value }))}
              />
            </Field>
            <div className="modal-actions">
              <Button type="button" onClick={() => setCommenting(false)}>
                Отмена
              </Button>
              <Button type="submit" variant="primary">
                Сохранить комментарий
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {members && (
        <Modal title="Участники работы" onClose={() => setMembers(false)}>
          {authors.map((student, i) => (
            <div className="list-row" key={student!.id}>
              <div>
                <strong>{student!.name}</strong>
                <p>
                  {i === 0 ? 'Создатель работы' : 'Участник'} ·{' '}
                  {state.groups.find((g) => g.id === student!.groupId)?.name}
                </p>
              </div>
              <Link className="text-link" to={`/students/${student!.id}`}>
                Открыть
                <ArrowUpRight size={13} />
              </Link>
            </div>
          ))}
          {work.team && (
            <Link className="button primary" style={{ marginTop: 24 }} to={`/teams/${work.id}`}>
              Управлять командой
            </Link>
          )}
        </Modal>
      )}
    </div>
  );
}

export function VersionsPage() {
  const { id: workId } = useParams();
  const { state, mutate, notify } = useStore();
  const [remove, setRemove] = useState('');
  const [restore, setRestore] = useState('');
  const [preview, setPreview] = useState('');
  const [merging, setMerging] = useState(false);
  const [mergeIds, setMergeIds] = useState<string[]>([]);
  const work = state.works.find((w) => w.id === workId && !w.deletedAt);
  if (!work)
    return (
      <EmptyState
        title="Работа не найдена"
        action={
          <Link className="button" to="/library">
            К библиотеке
          </Link>
        }
      />
    );
  const duplicates = duplicateWorks(state, work);
  const previewVersion = work.versions.find((version) => version.id === preview);
  return (
    <div className="page">
      <PageHeader
        title="История версий"
        actions={
          duplicates.length > 0 ? (
            <Button onClick={() => setMerging(true)}>Объединить дубли</Button>
          ) : undefined
        }
        description={`${work.title} · ${work.number}`}
        back={{ to: `/work/${work.id}`, label: 'К работе' }}
      />
      <Notice title="Одобренная версия остаётся доступной">
        Новая версия становится основной после проверки и одобрения. Старые версии сохраняются до ручного
        удаления.
      </Notice>
      <Table label="Версии работы">
        <thead>
          <tr>
            <th>Версия</th>
            <th>Дата / автор</th>
            <th>Изменения</th>
            <th>Проверка</th>
            <th>Действия</th>
          </tr>
        </thead>
        <tbody>
          {[...work.versions].reverse().map((v) => (
            <tr key={v.id}>
              <td>
                <strong>Версия {v.number}</strong>
                {work.activeVersion === v.id && <small>Основная</small>}
              </td>
              <td>
                {formatDateTime(v.date)}
                <small>{state.students.find((s) => s.id === v.authorId)?.name || 'Владелец'}</small>
              </td>
              <td>
                {v.note}
                <small>
                  {v.file?.name} · {formatBytes(v.file?.size || 0)}
                </small>
              </td>
              <td>
                <Status status={v.status} />
              </td>
              <td>
                <div className="cell-actions">
                  <Button onClick={() => setPreview(v.id)} aria-label={`Посмотреть версию ${v.number}`}>
                    Посмотреть
                  </Button>
                  <Button
                    onClick={() =>
                      downloadText(
                        `${work.number}-v${v.number}.txt`,
                        `${work.title}\nВерсия ${v.number}\n${v.note}\nДемонстрационное описание, исходные файлы не сохраняются.`,
                      )
                    }
                  >
                    Скачать описание
                  </Button>
                  {v.status === 'ready' && v.id !== work.activeVersion && (
                    <Button onClick={() => setRestore(v.id)}>Восстановить</Button>
                  )}
                  <Button
                    variant="ghost"
                    disabled={v.id === work.activeVersion}
                    title={v.id === work.activeVersion ? 'Основную версию удалить нельзя' : undefined}
                    aria-label={`Удалить версию ${v.number}`}
                    icon={<Trash2 size={14} />}
                    onClick={() => setRemove(v.id)}
                  />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Link className="button" to={`/submit/${work.assignmentId}/update`}>
        Попробовать новую версию
      </Link>
      {previewVersion && (
        <Modal title={`Версия ${previewVersion.number}`} wide onClose={() => setPreview('')}>
          <p>
            <strong>{work.title}</strong>
          </p>
          <dl className="version-details">
            <div>
              <dt>Дата и время</dt>
              <dd>{formatDateTime(previewVersion.date)}</dd>
            </div>
            <div>
              <dt>Автор</dt>
              <dd>
                {state.students.find((student) => student.id === previewVersion.authorId)?.name || 'Владелец'}
              </dd>
            </div>
            <div>
              <dt>Файл</dt>
              <dd>
                {previewVersion.file?.name || 'Статья'} · {formatBytes(previewVersion.file?.size || 0)}
              </dd>
            </div>
            <div>
              <dt>Изменения</dt>
              <dd>{previewVersion.note}</dd>
            </div>
            <div>
              <dt>Проверка</dt>
              <dd>
                <Status status={previewVersion.status} />
              </dd>
            </div>
          </dl>
          {work.trustedDemo && previewVersion.status === 'ready' && work.status !== 'blocked' ? (
            <>
              <Cover work={work} />
              <p className="helper">
                Демо: выбранная версия показана на встроенном примере. Исходные файлы разных версий здесь не
                хранятся.
              </p>
              {['site', 'article', 'presentation', 'image'].includes(work.type) && (
                <Link className="button primary" to={`/view/${work.id}?version=${previewVersion.id}`}>
                  Открыть выбранную версию
                </Link>
              )}
            </>
          ) : (
            <Notice>
              Демо: доступны сведения о версии. Загруженный файл не сохранялся и не исполняется.
            </Notice>
          )}
        </Modal>
      )}
      {merging && (
        <Modal title="Объединить дубли" onClose={() => setMerging(false)}>
          <p>
            Основная запись — <strong>{work.number}</strong>. Совпадают контрольная сумма файла, участники,
            группа, задание и формат.
          </p>
          <p>
            Истории и заметки выбранных записей добавятся к основной. Дубли будут перемещены в корзину, их
            исходные сведения сохранятся. Основная версия не изменится.
          </p>
          {duplicates.map((item) => (
            <label className="check-field" key={item.id}>
              <input
                type="checkbox"
                checked={mergeIds.includes(item.id)}
                onChange={(event) =>
                  setMergeIds((ids) =>
                    event.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id),
                  )
                }
              />
              <span>
                {item.title} · {item.number}
              </span>
            </label>
          ))}
          <div className="modal-actions">
            <Button onClick={() => setMerging(false)}>Отмена</Button>
            <Button
              variant="primary"
              disabled={!mergeIds.length}
              onClick={() => {
                let snapshot: ReturnType<typeof mergeDuplicateWorks> | undefined;
                if (
                  !mutate((draft) => {
                    snapshot = mergeDuplicateWorks(draft, work.id, mergeIds);
                  })
                )
                  return;
                setMerging(false);
                setMergeIds([]);
                notify(
                  'Дубли объединены. Исходные записи сохранены в корзине.',
                  () => mutate((draft) => undoMerge(draft, snapshot!)),
                  10000,
                );
              }}
            >
              Объединить выбранные
            </Button>
          </div>
        </Modal>
      )}
      {remove && (
        <Confirm
          title="Удалить предыдущую версию?"
          description="Эта версия будет удалена из демонстрационных данных. Основная версия останется доступной."
          danger
          confirm="Удалить версию"
          onClose={() => setRemove('')}
          onConfirm={() => {
            mutate((s) => {
              const w = s.works.find((w) => w.id === work.id);
              if (w) w.versions = w.versions.filter((v) => v.id !== remove || v.id === w.activeVersion);
            });
            setRemove('');
            notify('Версия удалена.');
          }}
        />
      )}
      {restore && (
        <Confirm
          title="Восстановить эту версию?"
          description="Выбранная одобренная версия станет основной. Остальная история сохранится."
          confirm="Восстановить"
          onClose={() => setRestore('')}
          onConfirm={() => {
            mutate((s) => {
              const w = s.works.find((w) => w.id === work.id);
              if (w && w.versions.find((v) => v.id === restore)?.status === 'ready') {
                w.activeVersion = restore;
                w.status = 'ready';
                w.updatedAt = new Date().toISOString();
                logEvent(s, 'Версия восстановлена', w.title, 'info', w.id);
              }
            });
            setRestore('');
            notify('Основная версия изменена.');
          }}
        />
      )}
    </div>
  );
}

export function AccessPage() {
  const { id: workId } = useParams();
  const { state, mutate, notify } = useStore();
  const work = state.works.find((w) => w.id === workId && !w.deletedAt);
  const [confirm, setConfirm] = useState<{ action: 'revoke' | 'code'; id: string } | null>(null);
  const [newCode, setNewCode] = useState('');
  if (!work) return <EmptyState title="Работа не найдена" />;
  return (
    <div className="page">
      <PageHeader
        title="Доступ и обновления"
        description={`${work.title} · ${work.number}`}
        back={{ to: `/work/${work.id}`, label: 'К работе' }}
      />
      <div className="panel">
        <h2>Обновление работы</h2>
        <Notice>
          Ссылка на задание бессрочная. Разрешение обновлений управляется отдельно. В демо эти настройки
          влияют только на локальные сценарии.
        </Notice>
        <label className="check-field">
          <input
            type="checkbox"
            checked={work.updatesAllowed}
            onChange={(e) => {
              mutate((s) => {
                const w = s.works.find((w) => w.id === work.id);
                if (w) w.updatesAllowed = e.target.checked;
              });
              notify(e.target.checked ? 'Обновления открыты.' : 'Обновления закрыты.');
            }}
          />
          Разрешить обновления
        </label>
        {work.team && (
          <Field label="Кто может обновлять работу">
            <select
              value={work.updatePolicy}
              onChange={(e) => {
                const value = e.target.value as 'all' | 'creator';
                mutate((s) => {
                  const w = s.works.find((w) => w.id === work.id);
                  if (w) w.updatePolicy = value;
                });
              }}
            >
              <option value="all">Все участники</option>
              <option value="creator">Только создатель</option>
            </select>
          </Field>
        )}
      </div>
      <Table label="Личный доступ участников">
        <thead>
          <tr>
            <th>Участник</th>
            <th>Демонстрационный логин</th>
            <th>Состояние</th>
            <th>Действия</th>
          </tr>
        </thead>
        <tbody>
          {work.authors
            .map((a) => state.students.find((s) => s.id === a))
            .filter(Boolean)
            .map((s) => (
              <tr key={s!.id}>
                <td>{s!.name}</td>
                <td>{s!.login}</td>
                <td>{s!.revoked ? 'Отозван' : 'Разрешён'}</td>
                <td>
                  <div className="cell-actions">
                    <Button onClick={() => setConfirm({ action: 'code', id: s!.id })}>Новый код</Button>
                    {s!.revoked ? (
                      <Button
                        onClick={() => {
                          mutate((d) => {
                            const st = d.students.find((x) => x.id === s!.id);
                            if (st) st.revoked = false;
                          });
                          notify('Демо-доступ восстановлен.');
                        }}
                      >
                        Восстановить доступ
                      </Button>
                    ) : (
                      <Button variant="danger" onClick={() => setConfirm({ action: 'revoke', id: s!.id })}>
                        Отозвать доступ
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
        </tbody>
      </Table>
      {confirm && (
        <Confirm
          title={
            confirm.action === 'revoke' ? 'Отозвать личный доступ?' : 'Выдать новый демонстрационный код?'
          }
          description={
            confirm.action === 'revoke'
              ? 'Ученик не сможет обновлять свои работы в этой демонстрации. Сами работы сохранятся.'
              : 'Предыдущий код перестанет действовать. Это локальная имитация; настоящий аккаунт не создаётся.'
          }
          danger={confirm.action === 'revoke'}
          confirm={confirm.action === 'revoke' ? 'Отозвать доступ' : 'Создать код'}
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            const code = `DEMO-${id().slice(-8).toUpperCase()}`;
            mutate((s) => {
              const student = s.students.find((x) => x.id === confirm.id);
              if (student) {
                if (confirm.action === 'revoke') student.revoked = true;
                else {
                  student.code = code;
                  student.revoked = false;
                }
              }
            });
            if (confirm.action === 'code') setNewCode(code);
            notify(confirm.action === 'revoke' ? 'Демо-доступ отозван.' : 'Новый код создан.');
            setConfirm(null);
          }}
        />
      )}
      {newCode && (
        <Modal title="Новый демонстрационный код" onClose={() => setNewCode('')}>
          <Notice>{newCode}</Notice>
          <Button
            variant="primary"
            onClick={async () =>
              notify((await copyText(newCode)) ? 'Код скопирован.' : 'Копирование недоступно.')
            }
          >
            Скопировать
          </Button>
        </Modal>
      )}
    </div>
  );
}

const questions = [
  {
    text: 'В каком году Россия была провозглашена империей?',
    options: ['1700', '1721', '1762', '1812'],
    answer: 1,
  },
  {
    text: 'Какой город стал новой столицей при Петре I?',
    options: ['Москва', 'Казань', 'Санкт-Петербург', 'Новгород'],
    answer: 2,
  },
  {
    text: 'Как назывался документ о порядке государственной службы?',
    options: ['Табель о рангах', 'Судебник', 'Домострой', 'Летопись'],
    answer: 0,
  },
];
export function PublicViewPage() {
  const { id: workId } = useParams();
  const [params] = useSearchParams();
  const { state } = useStore();
  const work = state.works.find((w) => w.id === workId && !w.deletedAt);
  const [started, setStarted] = useState(false);
  const [question, setQuestion] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const [slide, setSlide] = useState(0);
  const [openedAt] = useState(Date.now);
  const run = params.get('run');
  const session = run
    ? state.runtime.find(
        (r) =>
          r.id === run &&
          r.workId === workId &&
          r.status === 'running' &&
          openedAt - r.lastActivityAt < 15 * 60 * 1000,
      )
    : null;
  const selectedVersion = params.get('version');
  const current = work?.versions.find((v) => v.id === (selectedVersion || work.activeVersion));
  const allowed =
    work?.trustedDemo &&
    work.status !== 'blocked' &&
    current?.status === 'ready' &&
    (run
      ? work.type === 'application' && !!session
      : ['site', 'article', 'presentation', 'image', 'document', 'pdf'].includes(work.type));
  useEffect(() => {
    document.title = `${allowed && work ? work.title : 'Предпросмотр недоступен'} · ARHIV`;
  }, [allowed, work]);
  return (
    <div className="public-view">
      <header className="public-header">
        <Link className="public-logo" to="/library">
          arhiv.
        </Link>
        <span>Безопасный встроенный пример · демо</span>
      </header>
      <main className="public-main">
        {!work || !allowed ? (
          <EmptyState
            title={run ? 'Демонстрация недоступна' : 'Предпросмотр недоступен'}
            description={
              run
                ? 'Сессия остановлена или создана в другом браузере. В демоверсии состояние между устройствами не передаётся.'
                : 'Можно открыть только встроенную одобренную демонстрационную работу. Загруженные файлы не исполняются.'
            }
            action={
              <Link className="button primary" to="/library">
                К демонстрации ARHIV
              </Link>
            }
          />
        ) : (
          <>
            {selectedVersion && (
              <p className="version-view-label">Просмотр версии {current?.number} · встроенный пример</p>
            )}
            <div className="view-return">
              <Link className="text-link" to={`/work/${work.id}`}>
                Вернуться к работе
              </Link>
            </div>
            {!['site', 'application', 'presentation'].includes(work.type) && (
              <h1 className="public-work-title">{work.title}</h1>
            )}
            {work.cover === 'quiz' ? (
              <div className="quiz-player">
                {done ? (
                  <>
                    <p>КВИЗ ЗАВЕРШЁН</p>
                    <h1>
                      {score} из {questions.length}
                    </h1>
                    <p>Демонстрация интерактивного учебного сайта.</p>
                    <Button
                      onClick={() => {
                        setQuestion(0);
                        setAnswer(null);
                        setScore(0);
                        setDone(false);
                      }}
                    >
                      Пройти ещё раз
                    </Button>
                  </>
                ) : (
                  <>
                    <p>
                      ИСТОРИЧЕСКИЙ КВИЗ · {question + 1} / {questions.length}
                    </p>
                    <h1>{questions[question].text}</h1>
                    <div className="quiz-options">
                      {questions[question].options.map((o, i) => (
                        <button
                          key={o}
                          className={answer === i ? 'selected' : ''}
                          aria-pressed={answer === i}
                          disabled={answer !== null}
                          onClick={() => {
                            setAnswer(i);
                            if (i === questions[question].answer) setScore((s) => s + 1);
                          }}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                    {answer !== null && (
                      <div className="quiz-feedback">
                        <p>
                          {answer === questions[question].answer
                            ? 'Верно!'
                            : `Верный ответ: ${questions[question].options[questions[question].answer]}`}
                        </p>
                        <Button
                          onClick={() => {
                            if (question === questions.length - 1) setDone(true);
                            else {
                              setQuestion((q) => q + 1);
                              setAnswer(null);
                            }
                          }}
                        >
                          {question === questions.length - 1 ? 'Показать результат' : 'Следующий вопрос'}
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : work.type === 'article' ? (
              <ArticleText
                content={
                  work.content.startsWith(work.title + '\n')
                    ? work.content.slice(work.title.length).trimStart()
                    : work.content
                }
              />
            ) : work.type === 'presentation' ? (
              <>
                <div className="preview-browser">
                  <Cover work={work} large />
                </div>
                <div className="panel">
                  <h2>{['Смутное время', 'Причины кризиса', 'Завершение Смуты'][slide]}</h2>
                  <p className="muted" style={{ margin: '16px 0' }}>
                    {
                      [
                        'Учебная презентация о событиях конца XVI — начала XVII века.',
                        'Династический кризис и социальные противоречия стали важными причинами Смутного времени.',
                        'В 1613 году Земский собор избрал царём Михаила Романова.',
                      ][slide]
                    }
                  </p>
                  <div className="actions">
                    <Button disabled={slide === 0} onClick={() => setSlide((s) => s - 1)}>
                      Назад
                    </Button>
                    <span>{slide + 1} / 3</span>
                    <Button disabled={slide === 2} onClick={() => setSlide((s) => s + 1)}>
                      Далее
                    </Button>
                  </div>
                </div>
              </>
            ) : work.type === 'site' ? (
              <>
                <section className="view-hero">
                  <p>ИСТОРИЯ / УЧЕБНЫЙ ПРОЕКТ</p>
                  <h1>Российская империя</h1>
                  <p style={{ letterSpacing: 0, fontSize: 15, marginBottom: 28 }}>
                    Путешествие через ключевые события российской истории.
                  </p>
                  <Button onClick={() => setStarted(!started)}>
                    {started ? 'Свернуть хронологию' : 'Начать изучение'}
                  </Button>
                </section>
                {started && (
                  <section className="timeline-items" aria-label="Хронология">
                    <article className="timeline-item">
                      <h3>1721</h3>
                      <p>Провозглашение Российской империи.</p>
                    </article>
                    <article className="timeline-item">
                      <h3>1762</h3>
                      <p>Начало правления Екатерины II.</p>
                    </article>
                    <article className="timeline-item">
                      <h3>1812</h3>
                      <p>Отечественная война.</p>
                    </article>
                  </section>
                )}
              </>
            ) : work.type === 'application' ? (
              <section className="view-hero">
                <p>RUNTIME · ДЕМОНСТРАЦИЯ ИНТЕРФЕЙСА</p>
                <h1>Учебный сайт</h1>
                <p>Эта страница встроена в приложение. Программа на сервере не запускается.</p>
                <Button style={{ marginTop: 24 }} onClick={() => setStarted(!started)}>
                  {started ? 'Задание выполнено' : 'Отметить учебное задание'}
                </Button>
                {started && (
                  <p style={{ marginTop: 20 }}>
                    <Check size={18} /> Состояние изменено локально.
                  </p>
                )}
              </section>
            ) : (
              <div className="preview-browser">
                <Cover work={work} large />
              </div>
            )}
            <p className="demo-caption">
              {work.number} · одобренная версия {current?.number}. Все материалы встроены в демоверсию.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
