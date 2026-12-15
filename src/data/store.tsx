import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { type DemoState } from './schema';
import { createSeed } from './seed';
import { finalizeDeletes, parseState, STORAGE_KEY } from './operations';

interface Toast {
  id: number;
  message: string;
  undo?: () => void;
  duration?: number;
}
interface Store {
  state: DemoState;
  mutate: (fn: (draft: DemoState) => void) => boolean;
  notify: (message: string, undo?: () => void, duration?: number) => void;
  reset: () => void;
  storageWarning: string;
  toast: Toast | null;
  dismissToast: () => void;
}
const Context = createContext<Store | null>(null);
export function StoreProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(() => {
    try {
      return { ...parseState(localStorage.getItem(STORAGE_KEY)), blocked: false };
    } catch {
      return { state: createSeed(), recovered: false, blocked: true };
    }
  });
  const [state, setState] = useState(initial.state);
  const ref = useRef(state);
  const [storageWarning, setStorageWarning] = useState(
    initial.blocked
      ? 'Хранилище браузера недоступно. Изменения сохранятся только в этой вкладке.'
      : initial.recovered
        ? 'Повреждённые или устаревшие демоданные восстановлены.'
        : '',
  );
  const [toast, setToast] = useState<Toast | null>(null);
  const notify = useCallback(
    (message: string, undo?: () => void, duration = 5000) =>
      setToast({ id: Date.now(), message, undo, duration }),
    [],
  );
  const persist = useCallback((next: DemoState) => {
    ref.current = next;
    setState(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      setStorageWarning('Браузер не смог сохранить изменения. Данные доступны только до закрытия вкладки.');
    }
  }, []);
  const mutate = useCallback(
    (fn: (draft: DemoState) => void) => {
      try {
        const next = structuredClone(ref.current);
        fn(next);
        next.revision++;
        persist(next);
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Не удалось выполнить действие.');
        return false;
      }
    },
    [notify, persist],
  );
  const reset = useCallback(() => {
    persist(createSeed());
    setToast(null);
    try {
      sessionStorage.removeItem('arhiv-demo:owner');
      sessionStorage.removeItem('arhiv-demo:student');
    } catch {
      /* optional demo session */
    }
    notify('Демонстрационные данные сброшены.');
  }, [notify, persist]);
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      if (ref.current.pendingDeletes.some((d) => d.expiresAt <= now))
        mutate((s) => {
          finalizeDeletes(s, now);
        });
      if (ref.current.runtime.some((r) => r.status === 'running' && now - r.lastActivityAt >= 15 * 60 * 1000))
        mutate((s) => {
          for (const r of s.runtime)
            if (r.status === 'running' && now - r.lastActivityAt >= 15 * 60 * 1000) {
              r.status = 'idle';
              r.endedAt = now;
              r.note = 'Остановлена после 15 минут бездействия';
            }
        });
    }, 1000);
    return () => clearInterval(timer);
  }, [mutate]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.duration || 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const listener = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        const next = parseState(e.newValue).state;
        ref.current = next;
        setState(next);
      }
    };
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  }, []);
  return (
    <Context.Provider
      value={{ state, mutate, notify, reset, storageWarning, toast, dismissToast: () => setToast(null) }}
    >
      {children}
    </Context.Provider>
  );
}
// Store hook lives with its provider so feature modules share one persisted state.
// eslint-disable-next-line react-refresh/only-export-components
export function useStore() {
  const value = useContext(Context);
  if (!value) throw new Error('StoreProvider is missing');
  return value;
}
