import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Bold, Check, Italic, List, LoaderCircle, Type } from 'lucide-react';
import { useStore } from '../data/store';
import { approveWorks, classifyFile, createWork, formatBytes, logEvent, safeUrl } from '../data/operations';
import { type FileMeta, type WorkType, typeLabels, workTypes } from '../data/schema';
import { Button, Field, FileDrop, Notice, PageHeader } from '../components/ui';
import { Cover } from '../components/Cover';

export function AddWorkPage({ article = false }: { article?: boolean }) {
  const { state, mutate } = useStore();
  const [step, setStep] = useState(1);
  const [source, setSource] = useState<'file' | 'link' | 'article'>(article ? 'article' : 'file');
  const [file, setFile] = useState<FileMeta | null>(null);
  const [url, setUrl] = useState('');
  const [verifiedUrl, setVerifiedUrl] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');
  const [type, setType] = useState<WorkType>('other');
  const [author, setAuthor] = useState('student-1');
  const [group, setGroup] = useState('group-1');
  const [catalog, setCatalog] = useState('');
  const [error, setError] = useState('');
  const [doneId, setDoneId] = useState('');
  const [draft, setDraft] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [scenario, setScenario] = useState<'success' | 'missing-index'>('success');
  const failureHeading = useRef<HTMLHeadingElement>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  useEffect(() => {
    if (step === 5) failureHeading.current?.focus({ preventScroll: true });
  }, [step]);
  function continueForm() {
    setError('');
    if (source === 'file' && !file) {
      setError('Прикрепите тестовый файл.');
      return;
    }
    if (source === 'link') {
      const valid = safeUrl(url);
      if (!valid) {
        setError('Введите полный адрес, начинающийся с https:// или http://.');
        return;
      }
      setVerifiedUrl(valid);
      setType('link');
    } else if (source === 'article') {
      if (!content.trim()) {
        setError('Напишите текст статьи.');
        return;
      }
      setType('article');
    } else if (file) {
      setType(classifyFile(file.name));
      if (!title) setTitle(file.name.replace(/\.[^.]+$/, ''));
    }
    setStep(2);
  }
  function finish(isDraft = false) {
    setError('');
    if (!title.trim()) {
      setError('Введите название работы.');
      return;
    }
    if (state.settings.lowStorage) {
      setError('Недостаточно места — включён демонстрационный сценарий в разделе «Хранилище».');
      return;
    }
    setDraft(isDraft);
    setStep(3);
    timer.current = setTimeout(() => {
      if (!isDraft && scenario === 'missing-index') {
        mutate((s) =>
          logEvent(
            s,
            'Ошибка публикации · демо',
            'Выбран сценарий отсутствующего index.html. Архив не распаковывался и не проверялся.',
            'warning',
          ),
        );
        setStep(5);
        return;
      }
      let newId = '';
      const success = mutate((s) => {
        newId = createWork(s, {
          title,
          description,
          type: source === 'article' ? 'article' : source === 'link' ? 'link' : type,
          authors: [author],
          groupId: group,
          catalogId: catalog,
          assignmentId: 'history-project',
          team: false,
          file: file || undefined,
          content: source === 'article' ? content : '',
          url: source === 'link' ? verifiedUrl : '',
          owner: true,
          draft: isDraft,
        });
        if (!isDraft) approveWorks(s, [newId]);
      });
      if (success) {
        setDoneId(newId);
        setStep(4);
      } else {
        setError('Не удалось добавить работу. Проверьте свободное место и повторите.');
        setStep(2);
      }
    }, 1000);
  }
  function format(mode: 'bold' | 'italic' | 'list' | 'heading') {
    const el = editor.current;
    if (!el) return;
    const start = el.selectionStart,
      end = el.selectionEnd;
    const selected = content.slice(start, end) || 'текст';
    const piece =
      mode === 'bold'
        ? `**${selected}**`
        : mode === 'italic'
          ? `_${selected}_`
          : mode === 'list'
            ? `\n- ${selected}`
            : `\n## ${selected}`;
    setContent(content.slice(0, start) + piece + content.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + piece.length, start + piece.length);
    });
  }
  return (
    <div className="page">
      <PageHeader
        title={article ? 'Новая статья' : 'Добавить работу'}
        description="Загрузите тестовый файл, добавьте ссылку или напишите статью."
        back={{ to: '/library', label: 'Все работы' }}
      />
      {step < 3 ? (
        <div className="wizard">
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
                  className={source === 'file' ? 'active' : ''}
                  aria-pressed={source === 'file'}
                  onClick={() => {
                    setSource('file');
                    setError('');
                  }}
                >
                  Загрузить файл
                </Button>
                <Button
                  className={source === 'link' ? 'active' : ''}
                  aria-pressed={source === 'link'}
                  onClick={() => {
                    setSource('link');
                    setError('');
                  }}
                >
                  Добавить ссылку
                </Button>
                <Button
                  className={source === 'article' ? 'active' : ''}
                  aria-pressed={source === 'article'}
                  onClick={() => {
                    setSource('article');
                    setError('');
                  }}
                >
                  Написать статью
                </Button>
              </div>
              {source === 'file' ? (
                <FileDrop value={file} onChange={setFile} />
              ) : source === 'link' ? (
                <>
                  <Field label="Адрес страницы" error={error}>
                    <input
                      type="url"
                      maxLength={2000}
                      placeholder="https://example.com/project"
                      value={url}
                      onChange={(e) => {
                        setUrl(e.target.value);
                        setVerifiedUrl('');
                        setError('');
                      }}
                    />
                  </Field>
                  <Button
                    onClick={() => {
                      const checked = safeUrl(url);
                      if (!checked)
                        setError('Нужен корректный адрес https:// или http:// без логина и пароля.');
                      else {
                        setVerifiedUrl(checked);
                        setError('');
                      }
                    }}
                  >
                    Проверить адрес
                  </Button>
                  {verifiedUrl && (
                    <Notice title="Формат адреса корректен">
                      {verifiedUrl}
                      <p>Демо проверяет только формат. Сайт не запрашивается.</p>
                    </Notice>
                  )}
                </>
              ) : (
                <>
                  <Field label="Название статьи">
                    <input
                      maxLength={160}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Введите название статьи"
                    />
                  </Field>
                  <div
                    className="actions"
                    style={{
                      background: 'var(--bg)',
                      padding: 8,
                      border: '1px solid var(--line)',
                      borderRadius: '6px 6px 0 0',
                    }}
                  >
                    <Button variant="ghost" onClick={() => format('heading')} icon={<Type size={15} />}>
                      Заголовок
                    </Button>
                    <Button
                      variant="ghost"
                      aria-label="Полужирный текст"
                      onClick={() => format('bold')}
                      icon={<Bold size={15} />}
                    />
                    <Button
                      variant="ghost"
                      aria-label="Курсив"
                      onClick={() => format('italic')}
                      icon={<Italic size={15} />}
                    />
                    <Button variant="ghost" onClick={() => format('list')} icon={<List size={15} />}>
                      Список
                    </Button>
                  </div>
                  <textarea
                    ref={editor}
                    aria-label="Содержание статьи"
                    rows={13}
                    maxLength={100000}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Начните писать…"
                    style={{ borderRadius: '0 0 6px 6px' }}
                  />
                  <p className="helper">
                    {content.trim() ? content.trim().split(/\s+/).length : 0} слов · Форматирование
                    поддерживает заголовки, выделение и списки. HTML отображается как текст.
                  </p>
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
                  <strong>
                    {source === 'file' ? file?.name : source === 'link' ? verifiedUrl : 'Новая статья'}
                  </strong>
                  <small>
                    {file && source === 'file'
                      ? `${formatBytes(file.size)} · сохраняются только сведения`
                      : 'Демонстрационный материал'}
                  </small>
                </div>
                <Button variant="ghost" onClick={() => setStep(1)}>
                  Изменить источник
                </Button>
              </div>
              <div className="add-details">
                <div>
                  <Field label="Название работы" error={error}>
                    <input
                      value={title}
                      onChange={(e) => {
                        setTitle(e.target.value);
                        setError('');
                      }}
                      required
                      maxLength={160}
                      placeholder="Название учебного проекта"
                    />
                  </Field>
                  <div className="form-grid">
                    <Field label="Автор">
                      <select value={author} onChange={(e) => setAuthor(e.target.value)}>
                        {state.students.map((s) => (
                          <option value={s.id} key={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Группа">
                      <select value={group} onChange={(e) => setGroup(e.target.value)}>
                        {state.groups.map((g) => (
                          <option value={g.id} key={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <Field label="Каталог (необязательно)">
                    <select value={catalog} onChange={(e) => setCatalog(e.target.value)}>
                      <option value="">Без каталога</option>
                      {state.catalogs.map((c) => (
                        <option value={c.id} key={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Тип работы">
                    <select
                      disabled={source !== 'file'}
                      value={source === 'article' ? 'article' : source === 'link' ? 'link' : type}
                      onChange={(e) => setType(e.target.value as WorkType)}
                    >
                      {workTypes.map((t) => (
                        <option key={t} value={t}>
                          {typeLabels[t]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Описание">
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={4}
                      maxLength={8000}
                      placeholder="Кратко опишите работу"
                    />
                  </Field>
                </div>
                <aside className="add-preview">
                  <h3 style={{ fontSize: 13, marginBottom: 12 }}>Предварительный просмотр</h3>
                  <Cover work={{ title: title || 'Новая работа', type, cover: 'generic' }} />
                  <Notice title="Только метаданные">
                    Загружаемый код не исполняется. Для пользовательских файлов доступна карточка со
                    сведениями, без активного предпросмотра.
                  </Notice>
                </aside>
              </div>
            </>
          )}
          {step === 2 && (
            <Field
              label="Демонстрационный сценарий"
              hint="Выберите подготовленный результат публикации. Содержимое файла не проверяется."
            >
              <select
                value={scenario}
                onChange={(event) => setScenario(event.target.value as 'success' | 'missing-index')}
              >
                <option value="success">Успешная публикация</option>
                <option value="missing-index">Ошибка: отсутствует index.html · демо</option>
              </select>
            </Field>
          )}
          {error && source !== 'link' && (
            <p role="alert" className="field-error">
              {error}
            </p>
          )}
          <div className="form-actions">
            {step === 1 ? (
              <Link className="button" to="/library">
                Отмена
              </Link>
            ) : (
              <Button onClick={() => setStep(1)}>Назад</Button>
            )}
            <div className="actions">
              {step === 2 && <Button onClick={() => finish(true)}>Сохранить черновик</Button>}
              <Button variant="primary" onClick={() => (step === 1 ? continueForm() : finish())}>
                {step === 1 ? 'Продолжить' : 'Добавить и опубликовать'}
              </Button>
            </div>
          </div>
        </div>
      ) : step === 3 ? (
        <div className="success-card">
          <div className="success-icon">
            <LoaderCircle className="spin" size={28} />
          </div>
          <h2>{draft ? 'Сохраняем черновик' : 'Публикуем работу · демо'}</h2>
          <p>Подготавливаем локальную карточку. Внешние проверки не выполняются.</p>
          <div
            className="storage-meter"
            style={{ marginTop: 30 }}
            role="progressbar"
            aria-label="Демонстрационная публикация"
            aria-valuenow={65}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span style={{ width: '65%' }} />
          </div>
        </div>
      ) : step === 5 ? (
        <div className="success-card">
          <div className="success-icon" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
            <AlertTriangle size={28} />
          </div>
          <h2 ref={failureHeading} tabIndex={-1} style={{ outline: 'none' }}>
            Не удалось опубликовать
          </h2>
          <p>Подготовленный пример ошибки публикации.</p>
          <Notice tone="danger" title="Не найдена точка входа index.html">
            Это выбранный демонстрационный сценарий. Архив не распаковывался и не проверялся, его содержимое
            не выполнялось.
          </Notice>
          <p>
            Работа не добавлена в библиотеку. Можно заменить источник, изменить сценарий или сохранить
            сведения как черновик.
          </p>
          <div className="actions">
            <Button
              variant="primary"
              onClick={() => {
                setError('');
                setStep(1);
              }}
            >
              Заменить источник
            </Button>
            <Button
              onClick={() => {
                setError('');
                setStep(2);
              }}
            >
              Вернуться к параметрам
            </Button>
            <Button onClick={() => finish(true)}>Сохранить как черновик</Button>
          </div>
        </div>
      ) : (
        <div className="success-card">
          <div className="success-icon">
            <Check size={28} />
          </div>
          <h2>{draft ? 'Черновик сохранён' : 'Работа добавлена в демобиблиотеку'}</h2>
          <p>
            {draft ? 'Вернитесь к работе через список библиотеки.' : 'Сведения сохранены в этом браузере.'}
          </p>
          <Notice title="Демонстрационная публикация">
            Реального размещения файлов и проверки безопасности не было. Выбранный файл не сохранялся и не
            запускался.
          </Notice>
          <div className="actions">
            <Link className="button primary" to={`/work/${doneId}`}>
              Открыть работу
            </Link>
            <Link className="button" to="/library">
              В библиотеку
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
