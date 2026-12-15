import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowUpRight, Check, ChevronDown, FileUp, LoaderCircle, Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { inspectFile, formatBytes } from '../data/operations';
import { statusLabels, type FileMeta, type WorkStatus } from '../data/schema';
import { useStore } from '../data/store';

export function DemoToast() {
  const { toast, dismissToast } = useStore();
  if (!toast) return null;
  return (
    <div className="toast" role="status">
      <span>{toast.message}</span>
      {toast.undo && (
        <button
          onClick={() => {
            dismissToast();
            toast.undo?.();
          }}
        >
          Отменить
        </button>
      )}
      <button aria-label="Скрыть уведомление" onClick={dismissToast}>
        <X size={15} />
      </button>
    </div>
  );
}

export function Button({
  variant = 'secondary',
  icon,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  icon?: ReactNode;
}) {
  return (
    <button {...props} className={`button ${variant} ${className}`}>
      {icon}
      {children}
    </button>
  );
}
export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  back?: { to: string; label: string };
}) {
  useEffect(() => {
    document.title = `${title} · ARHIV`;
  }, [title]);
  return (
    <header className="page-heading">
      {back && (
        <Link className="back-link" to={back.to}>
          <ArrowLeft size={14} />
          {back.label}
        </Link>
      )}
      <div className="heading-row">
        <div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="heading-actions">{actions}</div>}
      </div>
    </header>
  );
}
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  const generatedId = useId();
  const child = isValidElement<{
    id?: string;
    'aria-describedby'?: string;
    'aria-invalid'?: boolean | 'true' | 'false';
  }>(children)
    ? children
    : null;
  const controlId = child?.props.id || generatedId;
  const description = [
    child?.props['aria-describedby'],
    hint ? `${generatedId}-hint` : '',
    error ? `${generatedId}-error` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={`field ${error ? 'has-error' : ''}`}>
      <label className="field-label" htmlFor={controlId}>
        {label}
      </label>
      {child
        ? cloneElement(child, {
            id: controlId,
            'aria-describedby': description || undefined,
            'aria-invalid': error ? true : child.props['aria-invalid'],
          })
        : children}
      {hint && <small id={`${generatedId}-hint`}>{hint}</small>}
      {error && (
        <small id={`${generatedId}-error`} role="alert" className="field-error">
          {error}
        </small>
      )}
    </div>
  );
}
export function Notice({
  children,
  tone = 'info',
  title,
}: {
  children: ReactNode;
  tone?: 'info' | 'success' | 'warning' | 'danger';
  title?: string;
}) {
  return (
    <div className={`notice ${tone}`}>
      {title && <strong>{title}</strong>}
      <div>{children}</div>
    </div>
  );
}
export function Status({ status }: { status: WorkStatus }) {
  return (
    <span className={`status ${status}`}>
      <span aria-hidden="true" className="status-dot" />
      {statusLabels[status]}
    </span>
  );
}
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-mark" aria-hidden="true">
        <Search size={25} strokeWidth={1.4} />
      </div>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}
let openModalCount = 0;
let originalBodyOverflow = '';
export function Modal({
  title,
  children,
  onClose,
  wide = false,
  small = false,
  className = '',
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  small?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    if (dialog && !dialog.open) dialog.showModal();
    if (openModalCount === 0) originalBodyOverflow = document.body.style.overflow;
    openModalCount++;
    document.body.style.overflow = 'hidden';
    return () => {
      dialog?.close();
      openModalCount = Math.max(0, openModalCount - 1);
      document.body.style.overflow = openModalCount ? 'hidden' : originalBodyOverflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? 'modal-wide' : ''} ${small ? 'modal-small' : ''} ${className}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const controls = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]',
          ),
        ).filter((element) => element.getClientRects().length > 0);
        const first = controls[0],
          last = controls.at(-1);
        if (!first) {
          event.preventDefault();
          return;
        }
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            onClose();
        }
      }}
    >
      <div className="modal-header">
        <h2 id={titleId}>{title}</h2>
        <Button variant="ghost" aria-label="Закрыть окно" onClick={onClose} icon={<X size={18} />} />
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}
export function Confirm({
  title,
  description,
  confirm = 'Подтвердить',
  danger = false,
  onConfirm,
  onClose,
  children,
}: {
  title: string;
  description: string;
  confirm?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p>{description}</p>
      {children}
      <div className="modal-actions">
        <Button onClick={onClose}>Отмена</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
          {confirm}
        </Button>
      </div>
    </Modal>
  );
}
export function FileDrop({
  value,
  onChange,
  emptyTitle = 'Перетащите файл или архив сюда',
  typesText = 'ZIP, PDF, DOCX, PPTX, изображения и другие файлы',
  accept,
  onError,
}: {
  value: FileMeta | null;
  onChange: (file: FileMeta | null) => void;
  emptyTitle?: string;
  typesText?: string;
  accept?: string;
  onError?: (text: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState('');
  async function pick(file?: File) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      onChange(await inspectFile(file));
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Не удалось прочитать файл.';
      setError(message);
      onError?.(message);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }
  return (
    <div>
      <div
        className={`file-drop ${drag ? 'dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void pick(e.dataTransfer.files[0]);
        }}
      >
        <input
          className="visually-hidden"
          type="file"
          aria-label="Прикрепить тестовый файл"
          accept={accept}
          ref={inputRef}
          onChange={(e) => void pick(e.target.files?.[0])}
          disabled={busy}
        />
        {busy ? (
          <LoaderCircle className="spin" size={28} />
        ) : value ? (
          <Check size={26} />
        ) : (
          <FileUp size={28} strokeWidth={1.5} />
        )}
        <strong>{busy ? 'Читаем сведения о файле…' : value ? value.name : emptyTitle}</strong>
        <p>{value ? formatBytes(value.size) : typesText}</p>
        <Button
          type="button"
          variant={value ? 'secondary' : 'primary'}
          onClick={() => inputRef.current?.click()}
          disabled={busy}
        >
          {value ? 'Заменить файл' : 'Выбрать файл'}
        </Button>
        {value && (
          <Button type="button" variant="ghost" onClick={() => onChange(null)}>
            Убрать файл
          </Button>
        )}
      </div>
      <p className="helper">
        Демо: сохраняются только название, размер и контрольная сумма. Содержимое не отправляется и не
        запускается.
      </p>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
export function SearchField({
  value,
  onChange,
  placeholder = 'Поиск…',
  label = 'Поиск',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
}) {
  return (
    <div className="search-field">
      <Search size={17} aria-hidden="true" />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
export function Table({ children, label = 'Таблица данных' }: { children: ReactNode; label?: string }) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={label}>
      <table>{children}</table>
    </div>
  );
}
export function ArrowLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link className="text-link" to={to}>
      {children}
      <ArrowUpRight size={14} />
    </Link>
  );
}
export function SelectArrow() {
  return <ChevronDown size={14} aria-hidden="true" />;
}
export function Dropdown({
  label,
  trigger,
  children,
}: {
  label: string;
  trigger: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  useLayoutEffect(() => {
    if (!open || !button.current || !panel.current) return;
    const rect = button.current.getBoundingClientRect();
    const popup = panel.current.getBoundingClientRect();
    setPosition({
      left: Math.max(12, Math.min(rect.right - popup.width, window.innerWidth - popup.width - 12)),
      top: Math.max(
        12,
        rect.bottom + popup.height + 6 > window.innerHeight ? rect.top - popup.height - 6 : rect.bottom + 6,
      ),
    });
    panel.current.querySelector<HTMLElement>('button:not(:disabled),a[href]')?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const pointer = (event: PointerEvent) => {
      if (!button.current?.contains(event.target as Node) && !panel.current?.contains(event.target as Node))
        setOpen(false);
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        button.current?.focus();
      }
      if (!panel.current?.contains(event.target as Node)) return;
      if (event.key === 'Tab') {
        event.preventDefault();
        const scope = button.current?.closest('dialog') || document;
        const controls = Array.from(
          scope.querySelectorAll<HTMLElement>(
            'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]',
          ),
        ).filter(
          (element) =>
            element.getClientRects().length > 0 && !panel.current?.contains(element) && element.tabIndex >= 0,
        );
        const index = controls.indexOf(button.current!);
        setOpen(false);
        controls[(index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
        return;
      }
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>('button:not(:disabled),a[href]'));
      const current = items.indexOf(document.activeElement as HTMLElement);
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const index =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? items.length - 1
              : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[index]?.focus();
      }
    };
    const outsideScroll = (event: Event) => {
      if (panel.current?.contains(event.target as Node) || !button.current || !panel.current) return;
      const rect = button.current.getBoundingClientRect();
      const popup = panel.current.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      setPosition({
        left: Math.max(12, Math.min(rect.right - popup.width, window.innerWidth - popup.width - 12)),
        top: Math.max(
          12,
          rect.bottom + popup.height + 6 > window.innerHeight ? rect.top - popup.height - 6 : rect.bottom + 6,
        ),
      });
    };
    const blur = (event: FocusEvent) => {
      if (!panel.current?.contains(event.target as Node) && !button.current?.contains(event.target as Node))
        setOpen(false);
    };
    const resize = () => setOpen(false);
    document.addEventListener('pointerdown', pointer);
    document.addEventListener('keydown', keyboard);
    document.addEventListener('focusin', blur);
    document.addEventListener('scroll', outsideScroll, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', pointer);
      document.removeEventListener('keydown', keyboard);
      document.removeEventListener('focusin', blur);
      document.removeEventListener('scroll', outsideScroll, true);
      window.removeEventListener('resize', resize);
    };
  }, [open]);
  return (
    <div className="dropdown">
      <button
        ref={button}
        className="button ghost dropdown-trigger"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={(event) => {
          setPortalHost(event.currentTarget.closest('dialog') || document.body);
          setOpen((value) => !value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setPortalHost(event.currentTarget.closest('dialog') || document.body);
            setOpen(true);
          }
        }}
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          <div
            id={panelId}
            ref={panel}
            className="dropdown-content dropdown-portal"
            role="group"
            aria-label={label}
            style={position}
            onClick={(event) => {
              if ((event.target as HTMLElement).closest('button,a')) {
                button.current?.focus();
                setOpen(false);
              }
            }}
          >
            {children}
          </div>,
          portalHost || document.body,
        )}
    </div>
  );
}
