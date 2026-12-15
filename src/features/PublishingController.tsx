import { useEffect } from 'react';
import { articlePlainText } from '../data/article';
import { approveWorks, createWork, logEvent, notifyEvent, safeUrl } from '../data/operations';
import {
  clearComposer,
  PUBLISHING_EVENT,
  PUBLISHING_KEY,
  readPublications,
  writePublications,
} from '../data/publishing';
import { useStore } from '../data/store';

/** Local, metadata-only publication queue. Mounted once, outside route content. */
export function PublishingController() {
  const { mutate, notify } = useStore();
  useEffect(() => {
    let active = true;
    let processing = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    function finishDueJobs() {
      if (!active) return;
      for (const queued of readPublications().filter(
        (job) => job.status === 'pending' && Date.now() >= job.startedAt + job.duration,
      )) {
        // Re-read under the browser lock: another tab or reset may have removed it.
        const job = readPublications().find((item) => item.id === queued.id && item.status === 'pending');
        if (!job) continue;
        let error = '';
        const failedExample =
          !job.draft && job.form.source === 'file' && job.form.scenario === 'missing-index';
        const ok = mutate((state) => {
          try {
            if (state.works.some((work) => work.id === job.id)) return;
            if (failedExample) {
              logEvent(
                state,
                'Ошибка публикации · демо',
                'Выбран сценарий отсутствующего index.html. Архив не распаковывался и не проверялся.',
                'warning',
              );
              notifyEvent(
                state,
                'notifySystem',
                'Не удалось опубликовать работу',
                job.form.title + ': демонстрационный пример отсутствующего index.html.',
                'warning',
              );
              return;
            }
            const form = job.form;
            if (!form.title.trim()) throw new Error('Введите название работы.');
            if (!state.students.some((student) => student.id === form.author))
              throw new Error('Выбранный автор больше не существует. Укажите другого автора.');
            if (!state.groups.some((group) => group.id === form.group))
              throw new Error('Выбранная группа больше не существует. Укажите другую группу.');
            if (form.catalog && !state.catalogs.some((catalog) => catalog.id === form.catalog))
              throw new Error('Выбранный каталог больше не существует. Укажите другое расположение.');
            if (form.source === 'file' && !form.file) throw new Error('Прикрепите тестовый файл.');
            if (form.source === 'link' && (!safeUrl(form.url) || safeUrl(form.url) !== form.verifiedUrl))
              throw new Error('Проверьте адрес ссылки перед публикацией.');
            if (form.source === 'article' && !articlePlainText(form.content).trim())
              throw new Error('Напишите текст статьи.');
            const workId = createWork(state, {
              workId: job.id,
              title: form.title,
              description: form.description,
              type: form.source === 'article' ? 'article' : form.source === 'link' ? 'link' : form.type,
              authors: [form.author],
              groupId: form.group,
              catalogId: form.catalog,
              assignmentId: '',
              team: false,
              file: form.source === 'file' ? form.file || undefined : undefined,
              content: form.source === 'article' ? form.content : '',
              url: form.source === 'link' ? form.verifiedUrl : '',
              owner: true,
              draft: job.draft,
            });
            if (!job.draft) approveWorks(state, [workId]);
          } catch (reason) {
            error =
              reason instanceof Error
                ? reason.message
                : 'Не удалось добавить работу. Вернитесь к параметрам.';
            throw reason;
          }
        });
        const jobs = readPublications();
        const current = jobs.find((item) => item.id === job.id);
        if (!current) continue;
        current.status = ok && !failedExample ? 'success' : 'failed';
        current.error = failedExample
          ? 'Не найдена точка входа index.html'
          : error || (ok ? '' : 'Не удалось добавить работу. Вернитесь к параметрам.');
        if (current.status === 'success') {
          clearComposer(job.mode, job.id);
          notify(job.draft ? 'Черновик сохранён.' : 'Работа опубликована в демонстрационной библиотеке.');
        }
        writePublications(jobs);
      }
    }

    function schedule() {
      if (timer) clearTimeout(timer);
      const pending = readPublications().filter((job) => job.status === 'pending');
      if (active && pending.length) {
        const due = Math.min(...pending.map((job) => job.startedAt + job.duration));
        timer = setTimeout(
          () => {
            void tick();
          },
          Math.max(50, Math.min(30000, due - Date.now())),
        );
      }
    }

    async function tick() {
      if (!active || processing) return;
      processing = true;
      try {
        if (navigator.locks)
          await navigator.locks.request('arhiv-demo:publishing', { ifAvailable: true }, (lock) => {
            if (lock) finishDueJobs();
          });
        else finishDueJobs();
      } finally {
        processing = false;
        schedule();
      }
    }
    const changed = () => {
      void tick();
    };
    const storage = (event: StorageEvent) => {
      if (!event.key || event.key === PUBLISHING_KEY) changed();
    };
    window.addEventListener(PUBLISHING_EVENT, changed);
    window.addEventListener('storage', storage);
    changed();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      window.removeEventListener(PUBLISHING_EVENT, changed);
      window.removeEventListener('storage', storage);
    };
  }, [mutate, notify]);
  return null;
}
