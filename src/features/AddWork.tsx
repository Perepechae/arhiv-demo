import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Check, Copy, Globe, LoaderCircle } from 'lucide-react';
import { useStore } from '../data/store';
import { classifyFile, formatBytes, safeUrl } from '../data/operations';
import { articlePlainText } from '../data/article';
import { catalogOptions } from '../data/catalogs';
import { copyText, localLink } from '../data/clipboard';
import {
  createPublication,
  PUBLISHING_EVENT,
  PUBLISHING_KEY,
  readComposer,
  readPublications,
  writeComposer,
  type ComposerDraft,
  type Publication,
} from '../data/publishing';
import { type FileMeta, type WorkType, typeLabels, workTypes } from '../data/schema';
import { Button, Field, FileDrop, Notice, PageHeader } from '../components/ui';
import { Cover } from '../components/Cover';
import { ArticleEditor } from './ArticleEditor';
import { StorageErrorPage } from './System';
import './add-work.css';

export function AddWorkPage({ article = false }: { article?: boolean }) {
  const [params] = useSearchParams();
  return (
    <Composer key={`${article ? 'article' : 'file'}:${params.get('catalog') || ''}`} article={article} />
  );
}

function Composer({ article }: { article: boolean }) {
  const { state, notify } = useStore();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const mode = article ? 'article' : 'file';
  const [form, setForm] = useState<ComposerDraft>(() => {
    const saved = readComposer(mode);
    const requestedCatalog = params.get('catalog');
    const catalog =
      requestedCatalog && state.catalogs.some((item) => item.id === requestedCatalog)
        ? requestedCatalog
        : saved?.catalog || '';
    return {
      version: 1,
      source: article ? 'article' : 'file',
      file: null,
      url: '',
      verifiedUrl: '',
      title: '',
      description: '',
      content: '',
      type: article ? 'article' : 'other',
      author: article ? '' : state.students[0]?.id || '',
      group: state.students[0]?.groupId || state.groups[0]?.id || '',
      step: 1,
      scenario: 'success',
      activeJobId: '',
      ...saved,
      catalog,
    };
  });
  const [errors, setErrors] = useState<{
    title?: string;
    author?: string;
    content?: string;
    url?: string;
    general?: string;
  }>({});
  const [storageBlocked, setStorageBlocked] = useState(false);
  const jobId = params.get('publication') || '';
  const [job, setJob] = useState<Publication | undefined>(() =>
    readPublications().find((item) => item.id === jobId),
  );
  const [now, setNow] = useState(Date.now);
  const failureHeading = useRef<HTMLHeadingElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const authorInput = useRef<HTMLSelectElement>(null);
  const warnedStorage = useRef(false);
  const pendingRef = useRef(false);
  const source = article ? 'article' : form.source;
  const step = form.step;
  const catalogExists = !form.catalog || state.catalogs.some((item) => item.id === form.catalog);
  const destination = form.catalog && catalogExists ? `/catalog/${form.catalog}` : '/library';
  const catalogList = catalogOptions(state.catalogs);

  function update<K extends keyof ComposerDraft>(key: K, value: ComposerDraft[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors({});
  }

  useEffect(() => {
    if (!writeComposer(mode, form) && !warnedStorage.current) {
      warnedStorage.current = true;
      notify('Не удалось сохранить незавершённую форму в браузере. Ввод доступен до закрытия вкладки.');
    }
  }, [form, mode, notify]);

  useEffect(() => {
    const refresh = () => setJob(readPublications().find((item) => item.id === jobId));
    const storage = (event: StorageEvent) => {
      if (!event.key || event.key === PUBLISHING_KEY) refresh();
    };
    refresh();
    window.addEventListener(PUBLISHING_EVENT, refresh);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener(PUBLISHING_EVENT, refresh);
      window.removeEventListener('storage', storage);
    };
  }, [jobId]);

  useEffect(() => {
    if (job?.status !== 'pending') {
      pendingRef.current = false;
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [job?.status]);

  useEffect(() => {
    if (job?.status === 'failed') failureHeading.current?.focus({ preventScroll: true });
  }, [job?.status]);

  function changeFile(file: FileMeta | null) {
    setForm((current) => ({
      ...current,
      file,
      title: current.title || file?.name.replace(/\.[^.]+$/, '') || '',
      type:
        file && (current.type === 'other' || current.type === classifyFile(current.file?.name || ''))
          ? classifyFile(file.name)
          : current.type,
    }));
    setErrors({});
  }

  function continueForm(event?: FormEvent) {
    event?.preventDefault();
    setErrors({});
    if (source === 'file' && !form.file) {
      setErrors({ general: 'Прикрепите тестовый файл.' });
      return;
    }
    if (source === 'link') {
      const verifiedUrl = safeUrl(form.url);
      if (!verifiedUrl) {
        setErrors({ url: 'Введите полный адрес https:// или http:// без логина и пароля.' });
        return;
      }
      setForm((current) => ({ ...current, verifiedUrl, type: 'link', step: 2 }));
    } else update('step', 2);
  }

  function finish(draft = false, restored = form) {
    if (pendingRef.current) return;
    setErrors({});
    if (!restored.title.trim()) {
      setErrors({ title: article ? 'Введите заголовок статьи.' : 'Введите название работы.' });
      titleInput.current?.focus();
      return;
    }
    if (article && !articlePlainText(restored.content).trim()) {
      setErrors({ content: 'Напишите текст статьи.' });
      return;
    }
    if (!state.students.some((student) => student.id === restored.author)) {
      setErrors({
        author: restored.author
          ? 'Выбранный автор больше не существует. Выберите другого.'
          : 'Выберите автора.',
      });
      authorInput.current?.focus();
      return;
    }
    if (state.settings.lowStorage) {
      setStorageBlocked(true);
      return;
    }
    if (!catalogExists) {
      setErrors({ general: 'Выбранный каталог больше не существует. Укажите другое расположение.' });
      return;
    }
    try {
      pendingRef.current = true;
      const snapshot = { ...restored, source: article ? ('article' as const) : restored.source };
      const publication = createPublication(mode, snapshot, draft);
      setForm((current) => ({ ...current, activeJobId: publication.id }));
      setJob(publication);
      setNow(Date.now());
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.set('publication', publication.id);
        return next;
      });
    } catch (reason) {
      pendingRef.current = false;
      setErrors({ general: reason instanceof Error ? reason.message : 'Не удалось подготовить публикацию.' });
    }
  }

  function backToForm(replaceSource = false) {
    if (job) setForm({ ...job.form, activeJobId: '', step: replaceSource ? 1 : 2 });
    setErrors({});
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('publication');
      return next;
    });
  }

  if (storageBlocked) return <StorageErrorPage onReturn={() => setStorageBlocked(false)} />;
  const progress =
    job?.status === 'pending'
      ? Math.max(0, Math.min(99, Math.round(((now - job.startedAt) / job.duration) * 100)))
      : 100;
  const completedUrl = job ? localLink(`/work/${job.id}`) : '';
  const jobDestination =
    job?.form.catalog && state.catalogs.some((item) => item.id === job.form.catalog)
      ? `/catalog/${job.form.catalog}`
      : '/library';
  const catalogField = (
    <Field label="Каталог (необязательно)">
      <select value={form.catalog} onChange={(event) => update('catalog', event.target.value)}>
        <option value="">Без каталога</option>
        {!catalogExists && <option value={form.catalog}>Каталог больше не существует</option>}
        {catalogList.map(({ catalog, path }) => (
          <option value={catalog.id} key={catalog.id}>
            {path}
          </option>
        ))}
      </select>
    </Field>
  );
  const authorField = (
    <Field label="Автор" error={errors.author}>
      <select
        ref={authorInput}
        value={form.author}
        onChange={(event) => {
          const author = state.students.find((student) => student.id === event.target.value);
          setForm((current) => ({
            ...current,
            author: event.target.value,
            group: author?.groupId || current.group,
          }));
          setErrors({});
        }}
      >
        {!state.students.some((student) => student.id === form.author) && (
          <option value={form.author}>Выберите автора</option>
        )}
        {state.students.map((student) => (
          <option value={student.id} key={student.id}>
            {student.name}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <div className="page add-work-page">
      <PageHeader
        title={article ? 'Новая статья' : 'Добавить работу'}
        description={
          article
            ? 'Напишите текст прямо в облаке или вставьте готовый материал.'
            : job
              ? 'Демонстрационная публикация работы.'
              : 'Загрузите файл, архив с проектом или добавьте внешнюю ссылку.'
        }
      />
      {jobId && !job ? (
        <Notice title="Публикация не найдена">
          Запись могла быть очищена при сбросе демоданных.{' '}
          <Button onClick={() => backToForm()}>Вернуться к форме</Button>
        </Notice>
      ) : job ? (
        <section className="success-card publication-card">
          <div className={'success-icon' + (job.status === 'failed' ? ' publication-failed' : '')}>
            {job.status === 'pending' ? (
              <LoaderCircle className="spin" size={28} />
            ) : job.status === 'failed' ? (
              <AlertTriangle size={28} />
            ) : (
              <Check size={28} />
            )}
          </div>
          {job.status === 'pending' ? (
            <>
              <h2>{job.draft ? 'Сохраняем черновик' : 'Публикуем работу'}</h2>
              <p>Подготавливаем локальную карточку. Проверки показаны в демонстрационном режиме.</p>
              <ol className="publication-steps" aria-label="Этапы публикации">
                <li className={progress >= 25 ? 'complete' : ''}>
                  Сведения о работе {progress >= 25 && <Check size={14} />}
                </li>
                <li className={progress >= 55 ? 'complete' : ''}>
                  Проверка содержимого · демо {progress >= 55 && <Check size={14} />}
                </li>
                <li className={progress >= 90 ? 'complete' : ''}>
                  Подготовка карточки {progress >= 90 && <Check size={14} />}
                </li>
              </ol>
              <progress max={100} value={progress} aria-label="Демонстрационная публикация" />
              <p className="publication-progress">
                {progress}% · Можно перейти в каталог: подготовка продолжится в этом браузере.
              </p>
              <div className="actions">
                <Link className="button" to={jobDestination}>
                  Вернуться в каталог
                </Link>
              </div>
            </>
          ) : job.status === 'failed' ? (
            <>
              <h2 ref={failureHeading} tabIndex={-1}>
                Не удалось опубликовать
              </h2>
              <p>Сведения сохранены. Исправьте параметры и повторите публикацию.</p>
              <Notice tone="danger" title={job.error}>
                {job.error === 'Не найдена точка входа index.html'
                  ? 'Это выбранный демонстрационный сценарий. Архив не распаковывался и не проверялся, его содержимое не выполнялось.'
                  : 'Работа не добавлена. Введённые данные доступны при возврате к параметрам.'}
              </Notice>
              <div className="actions">
                {!article && (
                  <Button variant="primary" onClick={() => backToForm(true)}>
                    Заменить источник
                  </Button>
                )}
                <Button onClick={() => backToForm()}>Вернуться к параметрам</Button>
                <Button onClick={() => finish(true, { ...job.form, activeJobId: '' })}>
                  Сохранить как черновик
                </Button>
              </div>
            </>
          ) : (
            <>
              <h2>{job.draft ? 'Черновик сохранён' : 'Работа опубликована'}</h2>
              <p>
                {job.draft
                  ? 'Сведения доступны в библиотеке.'
                  : 'Демонстрационная карточка сохранена в этом браузере.'}
              </p>
              <div className="publication-address">
                <label htmlFor="published-work-url">Адрес работы · демо</label>
                <div>
                  <input id="published-work-url" value={completedUrl} readOnly />
                  <Button
                    onClick={async () =>
                      notify(
                        (await copyText(completedUrl))
                          ? 'Адрес работы скопирован.'
                          : 'Не удалось скопировать адрес. Выделите его в поле.',
                      )
                    }
                    icon={<Copy size={14} />}
                  >
                    Копировать
                  </Button>
                </div>
              </div>
              <ul className="publication-facts">
                <li>
                  <Check size={14} />
                  Сведения сохранены локально
                </li>
                <li>
                  <Check size={14} />
                  Пользовательский код не исполнялся
                </li>
              </ul>
              <p className="helper">
                Содержимое файлов не сохраняется. На другом устройстве локальная карточка недоступна.
              </p>
              <div className="actions">
                <Link className="button primary" to={`/work/${job.id}`}>
                  Открыть работу
                </Link>
                <Link className="button" to={jobDestination}>
                  В каталог
                </Link>
              </div>
            </>
          )}
        </section>
      ) : article ? (
        <form
          className="panel article-composer"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            finish();
          }}
        >
          <Field label="Заголовок" error={errors.title}>
            <input
              ref={titleInput}
              value={form.title}
              onChange={(event) => update('title', event.target.value)}
              maxLength={160}
              placeholder="Введите название статьи"
              required
            />
          </Field>
          <div className="form-grid">
            {authorField}
            {catalogField}
          </div>
          <ArticleEditor
            value={form.content}
            onChange={(value) => update('content', value)}
            error={errors.content}
          />
          {errors.general && (
            <p className="field-error" role="alert">
              {errors.general}
            </p>
          )}
          <div className="form-actions">
            <Button type="button" onClick={() => finish(true)}>
              Сохранить черновик
            </Button>
            <Button type="submit" variant="primary">
              Опубликовать
            </Button>
          </div>
        </form>
      ) : (
        <form
          className="wizard"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (step === 1) continueForm();
            else finish();
          }}
        >
          <div className="wizard-steps" role="group" aria-label="Шаги добавления">
            <span className={step === 1 ? 'active' : ''}>
              {step > 1 ? <Check size={14} /> : '1'} Источник
            </span>
            <span className={step === 2 ? 'active' : ''}>2 Информация</span>
            <span>3 Публикация</span>
          </div>
          {step === 1 ? (
            <>
              <div className="source-tabs" role="group" aria-label="Источник работы">
                <Button
                  type="button"
                  className={source === 'file' ? 'active' : ''}
                  aria-pressed={source === 'file'}
                  onClick={() => update('source', 'file')}
                >
                  Загрузить файл
                </Button>
                <Button
                  type="button"
                  className={source === 'link' ? 'active' : ''}
                  aria-pressed={source === 'link'}
                  onClick={() => update('source', 'link')}
                >
                  Добавить ссылку
                </Button>
                <Button
                  type="button"
                  onClick={() =>
                    navigate(
                      '/article/new' + (form.catalog ? '?catalog=' + encodeURIComponent(form.catalog) : ''),
                    )
                  }
                >
                  Написать статью
                </Button>
              </div>
              {source === 'file' ? (
                <FileDrop value={form.file} onChange={changeFile} />
              ) : (
                <>
                  <div className="link-source-row">
                    <Field label="Адрес страницы" error={errors.url}>
                      <input
                        type="url"
                        maxLength={2000}
                        placeholder="https://example.com/project"
                        value={form.url}
                        onChange={(event) => {
                          setForm((current) => ({ ...current, url: event.target.value, verifiedUrl: '' }));
                          setErrors({});
                        }}
                      />
                    </Field>
                    <Button
                      type="button"
                      onClick={() => {
                        const checked = safeUrl(form.url);
                        if (!checked)
                          setErrors({
                            url: 'Нужен корректный адрес https:// или http:// без логина и пароля.',
                          });
                        else {
                          update('verifiedUrl', checked);
                        }
                      }}
                    >
                      Проверить адрес
                    </Button>
                  </div>
                  {form.verifiedUrl && safeUrl(form.verifiedUrl) && (
                    <div className="link-source-preview">
                      <span className="link-preview-symbol" aria-hidden="true">
                        <Globe size={26} />
                      </span>
                      <div>
                        <strong>Внешняя ссылка</strong>
                        <span>{new URL(form.verifiedUrl).hostname}</span>
                        <small>✓ Формат адреса корректен · сайт не запрашивался</small>
                      </div>
                    </div>
                  )}
                  <p className="helper">В архиве сохранится карточка и ссылка на исходную страницу.</p>
                </>
              )}
              <div className="intro">
                <h3>Что произойдёт дальше?</h3>
                <p>
                  Заполните сведения о работе. Публикация и проверка будут смоделированы локально; содержимое
                  файлов никуда не отправится.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="selected-file">
                <div>
                  <strong>{source === 'file' ? form.file?.name : form.verifiedUrl}</strong>
                  <small>
                    {source === 'file' && form.file
                      ? `${formatBytes(form.file.size)} · сохраняются только сведения`
                      : 'Демонстрационный материал'}
                  </small>
                </div>
                <Button type="button" variant="ghost" onClick={() => update('step', 1)}>
                  Изменить источник
                </Button>
              </div>
              <div className="add-details">
                <div>
                  <Field label="Название работы" error={errors.title}>
                    <input
                      ref={titleInput}
                      value={form.title}
                      onChange={(event) => update('title', event.target.value)}
                      required
                      maxLength={160}
                      placeholder="Название учебного проекта"
                    />
                  </Field>
                  {authorField}
                  {catalogField}
                  <Field label="Группа">
                    <select value={form.group} onChange={(event) => update('group', event.target.value)}>
                      {!state.groups.some((group) => group.id === form.group) && (
                        <option value={form.group}>Выберите группу</option>
                      )}
                      {state.groups.map((group) => (
                        <option value={group.id} key={group.id}>
                          {group.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Тип работы">
                    <select
                      disabled={source !== 'file'}
                      value={source === 'link' ? 'link' : form.type}
                      onChange={(event) => update('type', event.target.value as WorkType)}
                    >
                      {workTypes.map((type) => (
                        <option key={type} value={type}>
                          {typeLabels[type]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Описание">
                    <textarea
                      value={form.description}
                      onChange={(event) => update('description', event.target.value)}
                      rows={4}
                      maxLength={8000}
                      placeholder="Кратко опишите работу"
                    />
                  </Field>
                </div>
                <aside className="add-preview">
                  <h3>Предварительный просмотр</h3>
                  <Cover
                    work={{
                      title: form.title || 'Новая работа',
                      type: source === 'link' ? 'link' : form.type,
                      cover: 'generic',
                    }}
                  />
                  <p className="helper">
                    Демо: загруженный файл не исполняется. Будет создана карточка со сведениями.
                  </p>
                </aside>
              </div>
              {source === 'file' && (
                <Field
                  label="Демонстрационный сценарий"
                  hint="Выберите подготовленный результат публикации. Содержимое файла не проверяется."
                >
                  <select
                    value={form.scenario}
                    onChange={(event) => update('scenario', event.target.value as ComposerDraft['scenario'])}
                  >
                    <option value="success">Успешная публикация</option>
                    <option value="missing-index">Ошибка: отсутствует index.html · демо</option>
                  </select>
                </Field>
              )}
            </>
          )}
          {errors.general && (
            <p role="alert" className="field-error">
              {errors.general}
            </p>
          )}
          <div className="form-actions">
            {step === 1 ? (
              <Link className="button" to={destination}>
                Отмена
              </Link>
            ) : (
              <Button type="button" onClick={() => update('step', 1)}>
                Назад
              </Button>
            )}
            <Button type="submit" variant="primary">
              {step === 1 ? 'Продолжить' : 'Добавить и опубликовать'}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
