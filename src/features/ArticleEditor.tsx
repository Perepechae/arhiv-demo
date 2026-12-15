import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bold, ImagePlus, Italic, Link as LinkIcon, List, Underline } from 'lucide-react';
import { Button, Field, FileDrop, Modal, Notice } from '../components/ui';
import {
  articleImageSchema,
  articlePlainText,
  encodeArticleImage,
  escapeArticleText,
  parseArticle,
  type ArticleImage,
  type ArticleInline,
} from '../data/article';
import { formatBytes, safeUrl } from '../data/operations';
import type { FileMeta } from '../data/schema';

const blockTags = new Set(['DIV', 'P', 'H2', 'H3', 'UL', 'OL', 'LI', 'FIGURE']);
const plainText = (value: string) => value.replace(/\u200b/g, '').replace(/\u00a0/g, ' ');

function appendInline(parent: Node, nodes: ArticleInline[]) {
  for (const node of nodes) {
    if (node.kind === 'text') parent.appendChild(document.createTextNode(node.text));
    else {
      const element = document.createElement(
        node.kind === 'bold'
          ? 'strong'
          : node.kind === 'italic'
            ? 'em'
            : node.kind === 'underline'
              ? 'u'
              : 'a',
      );
      if (node.kind === 'link') {
        element.setAttribute('href', node.href);
        element.setAttribute('target', '_blank');
        element.setAttribute('rel', 'noopener noreferrer');
      }
      appendInline(element, node.children);
      parent.appendChild(element);
    }
  }
}

function imageElement(image: ArticleImage) {
  const figure = document.createElement('figure');
  figure.contentEditable = 'false';
  figure.className = 'article-image-placeholder';
  figure.dataset.articleImage = encodeURIComponent(JSON.stringify(image));
  const title = document.createElement('strong');
  title.textContent = image.alt || image.name;
  const detail = document.createElement('span');
  detail.textContent = `${image.name} · ${formatBytes(image.size)}`;
  const note = document.createElement('small');
  note.textContent = 'Изображение · демо. Содержимое файла не сохраняется.';
  figure.append(title, detail, note);
  return figure;
}

function renderDocument(root: HTMLElement, value: string) {
  const fragment = document.createDocumentFragment();
  for (const block of parseArticle(value)) {
    if (block.kind === 'image') fragment.append(imageElement(block.image));
    else if (block.kind === 'list') {
      const list = document.createElement('ul');
      for (const item of block.items) {
        const row = document.createElement('li');
        appendInline(row, item);
        if (!row.textContent) row.append(document.createElement('br'));
        list.append(row);
      }
      fragment.append(list);
    } else {
      const element = document.createElement(block.kind === 'heading' ? 'h2' : 'p');
      appendInline(element, block.children);
      if (!element.textContent) element.append(document.createElement('br'));
      fragment.append(element);
    }
  }
  root.replaceChildren(fragment);
}

function serializeChildren(node: Node): string {
  let value = '';
  for (const child of node.childNodes) {
    if (child instanceof HTMLElement && blockTags.has(child.tagName) && value && !value.endsWith('\n'))
      value += '\n';
    value += serializeNode(child);
  }
  return value;
}

function serializeNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return escapeArticleText(plainText(node.textContent || ''));
  if (!(node instanceof HTMLElement)) return '';
  if (node.tagName === 'BR') return '\n';
  if (node.tagName === 'FIGURE' && node.dataset.articleImage) {
    try {
      return (
        encodeArticleImage(
          articleImageSchema.parse(JSON.parse(decodeURIComponent(node.dataset.articleImage))),
        ) + '\n'
      );
    } catch {
      return plainText(node.textContent || '') + '\n';
    }
  }
  const value = serializeChildren(node);
  if (!value) return '';
  if (node.tagName === 'B' || node.tagName === 'STRONG') return `**${value}**`;
  if (node.tagName === 'I' || node.tagName === 'EM') return `_${value}_`;
  if (node.tagName === 'U') return `++${value}++`;
  if (node.tagName === 'A') {
    const href = safeUrl(node.getAttribute('href') || '');
    return href
      ? `[${value.replace(/\n/g, ' ')}](${href.replace(/\(/g, '%28').replace(/\)/g, '%29')})`
      : value;
  }
  if (node.tagName === 'SPAN') {
    // Some native editing engines use a span for a formatting command. Only these
    // three formatting properties are serialized; arbitrary styles are discarded.
    let marked = value;
    if (node.style.fontWeight === 'bold' || Number(node.style.fontWeight) >= 600) marked = `**${marked}**`;
    if (node.style.fontStyle === 'italic') marked = `_${marked}_`;
    if (node.style.textDecorationLine.includes('underline')) marked = `++${marked}++`;
    return marked;
  }
  if (node.tagName === 'H2' || node.tagName === 'H3') return '## ' + value.replace(/\n$/, '') + '\n';
  if (node.tagName === 'LI') return '- ' + value.replace(/\n$/, '') + '\n';
  return blockTags.has(node.tagName) ? value.replace(/\n$/, '') + '\n' : value;
}

export function ArticleEditor({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const editor = useRef<HTMLDivElement>(null);
  const savedRange = useRef<Range | null>(null);
  const dialogRange = useRef<Range | null>(null);
  const serialized = useRef<string | null>(null);
  const history = useRef({ values: [value], index: 0 });
  const [dialog, setDialog] = useState<'link' | 'image' | null>(null);
  const [linkText, setLinkText] = useState('');
  const [url, setUrl] = useState('');
  const [image, setImage] = useState<FileMeta | null>(null);
  const [alt, setAlt] = useState('');
  const [dialogError, setDialogError] = useState('');
  const [editorError, setEditorError] = useState('');
  const [active, setActive] = useState({
    bold: false,
    italic: false,
    underline: false,
    list: false,
    heading: false,
  });

  useLayoutEffect(() => {
    if (editor.current && serialized.current !== value) {
      renderDocument(editor.current, value);
      serialized.current = value;
    }
  }, [value]);

  useEffect(() => {
    const remember = () => {
      const selection = document.getSelection();
      if (!selection?.rangeCount || !editor.current) return;
      const range = selection.getRangeAt(0);
      if (!editor.current.contains(range.startContainer) || !editor.current.contains(range.endContainer))
        return;
      savedRange.current = range.cloneRange();
      const element =
        range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
      setActive({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        list: !!element?.closest('ul, ol'),
        heading: !!element?.closest('h2, h3'),
      });
    };
    document.addEventListener('selectionchange', remember);
    return () => document.removeEventListener('selectionchange', remember);
  }, []);

  function restoreSelection(snapshot = savedRange.current?.cloneRange()) {
    const root = editor.current;
    if (!root) return null;
    // Focusing a contenteditable may synchronously change Selection in Firefox.
    // Clone the requested range before focus, then restore that exact range.
    const valid = snapshot && root.contains(snapshot.startContainer) && root.contains(snapshot.endContainer);
    const range = valid ? snapshot : document.createRange();
    root.focus();
    if (!valid) {
      range.selectNodeContents(root);
      range.collapse(false);
    }
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return range;
  }

  function rememberChange() {
    if (!editor.current) return;
    const next = serializeChildren(editor.current).replace(/\n$/, '');
    if (next.length > 100000) {
      renderDocument(editor.current, serialized.current || '');
      setEditorError('Статья не должна превышать 100 000 символов.');
      return;
    }
    setEditorError('');
    if (next === serialized.current) return;
    serialized.current = next;
    const current = history.current;
    current.values = [...current.values.slice(0, current.index + 1), next].slice(-100);
    current.index = current.values.length - 1;
    onChange(next);
  }

  function format(
    command: 'bold' | 'italic' | 'underline' | 'insertUnorderedList' | 'formatBlock',
    argument?: 'p' | 'h2',
  ) {
    if (!restoreSelection()) return;
    // Only fixed browser editing commands are allowed. Never insertHTML, user
    // markup, script, a URL command, or arbitrary command names.
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand(command, false, argument);
    rememberChange();
    document.dispatchEvent(new Event('selectionchange'));
  }

  function insertPlainText(text: string) {
    const range = restoreSelection();
    if (!range) return;
    const clean = text.slice(0, 100000);
    range.deleteContents();
    const node = document.createTextNode(clean);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    savedRange.current = range.cloneRange();
    rememberChange();
  }

  function insertNode(node: HTMLElement) {
    const insertionRange = dialogRange.current?.cloneRange();
    setDialog(null);
    requestAnimationFrame(() => {
      const range = restoreSelection(insertionRange);
      if (!range) return;
      range.deleteContents();
      range.insertNode(node);
      const tail = document.createTextNode('\u200b');
      node.after(tail);
      range.setStart(tail, 1);
      range.collapse(true);
      const selection = document.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      savedRange.current = range.cloneRange();
      rememberChange();
    });
  }

  function undo(redo = false) {
    const current = history.current;
    const index = Math.max(0, Math.min(current.values.length - 1, current.index + (redo ? 1 : -1)));
    if (index === current.index || !editor.current) return;
    current.index = index;
    const next = current.values[index];
    renderDocument(editor.current, next);
    serialized.current = next;
    savedRange.current = null;
    restoreSelection();
    onChange(next);
  }

  return (
    <div className="article-editor-field">
      <label id="article-content-label" className="field-label">
        Содержание
      </label>
      <div
        className="article-toolbar"
        role="toolbar"
        aria-label="Форматирование статьи"
        onMouseDown={(event) => {
          if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
        }}
      >
        <select
          aria-label="Стиль текста"
          value={active.heading ? 'h2' : 'p'}
          onChange={(event) => format('formatBlock', event.target.value as 'p' | 'h2')}
        >
          <option value="p">Обычный текст</option>
          <option value="h2">Заголовок</option>
        </select>
        <Button
          type="button"
          variant="ghost"
          aria-label="Полужирный текст"
          aria-pressed={active.bold}
          onClick={() => format('bold')}
          icon={<Bold size={16} />}
        />
        <Button
          type="button"
          variant="ghost"
          aria-label="Курсив"
          aria-pressed={active.italic}
          onClick={() => format('italic')}
          icon={<Italic size={16} />}
        />
        <Button
          type="button"
          variant="ghost"
          aria-label="Подчёркнутый текст"
          aria-pressed={active.underline}
          onClick={() => format('underline')}
          icon={<Underline size={16} />}
        />
        <Button
          type="button"
          variant="ghost"
          aria-pressed={active.list}
          onClick={() => format('insertUnorderedList')}
          icon={<List size={16} />}
        >
          Список
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            dialogRange.current = savedRange.current?.cloneRange() || null;
            setLinkText(savedRange.current?.toString() || '');
            setUrl('');
            setDialogError('');
            setDialog('link');
          }}
          icon={<LinkIcon size={16} />}
        >
          Ссылка
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            dialogRange.current = savedRange.current?.cloneRange() || null;
            setImage(null);
            setAlt('');
            setDialogError('');
            setDialog('image');
          }}
          icon={<ImagePlus size={16} />}
        >
          Изображения
        </Button>
      </div>
      <div
        ref={editor}
        className="article-editor"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label="Содержание статьи"
        aria-multiline="true"
        aria-invalid={!!(error || editorError)}
        aria-describedby={error || editorError ? 'article-content-error' : 'article-content-help'}
        data-placeholder="Начните писать…"
        data-empty={!articlePlainText(value).trim()}
        onInput={rememberChange}
        onPaste={(event) => {
          event.preventDefault();
          insertPlainText(event.clipboardData.getData('text/plain'));
        }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          insertPlainText(event.dataTransfer.getData('text/plain'));
        }}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest('a')) event.preventDefault();
        }}
        onKeyDown={(event) => {
          if (!(event.metaKey || event.ctrlKey)) return;
          if (event.key.toLowerCase() === 'z' || event.key.toLowerCase() === 'y') {
            event.preventDefault();
            undo(event.shiftKey || event.key.toLowerCase() === 'y');
          }
        }}
      />
      {error || editorError ? (
        <p id="article-content-error" className="field-error" role="alert">
          {error || editorError}
        </p>
      ) : null}
      <p className="helper" id="article-content-help">
        {articlePlainText(value).trim() ? articlePlainText(value).trim().split(/\s+/).length : 0} слов ·
        Изображения сохраняются только как демонстрационные подписи. HTML не исполняется.
      </p>
      {dialog === 'link' &&
        createPortal(
          <Modal title="Добавить ссылку" onClose={() => setDialog(null)}>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                event.stopPropagation();
                const href = safeUrl(url);
                if (!href || !linkText.trim()) {
                  setDialogError('Укажите текст и полный адрес https:// или http:// без логина и пароля.');
                  return;
                }
                const anchor = document.createElement('a');
                anchor.href = href;
                anchor.rel = 'noopener noreferrer';
                anchor.target = '_blank';
                anchor.textContent = linkText.trim();
                insertNode(anchor);
              }}
            >
              <Field label="Текст ссылки">
                <input
                  value={linkText}
                  maxLength={240}
                  onChange={(event) => setLinkText(event.target.value)}
                  required
                />
              </Field>
              <Field label="Адрес ссылки" error={dialogError}>
                <input
                  value={url}
                  maxLength={2000}
                  onChange={(event) => setUrl(event.target.value)}
                  required
                  placeholder="https://example.com"
                />
              </Field>
              <div className="modal-actions">
                <Button type="button" onClick={() => setDialog(null)}>
                  Отмена
                </Button>
                <Button type="submit" variant="primary">
                  Вставить ссылку
                </Button>
              </div>
            </form>
          </Modal>,
          document.body,
        )}
      {dialog === 'image' &&
        createPortal(
          <Modal title="Добавить изображение" onClose={() => setDialog(null)}>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (!image) {
                  setDialogError('Выберите тестовое изображение PNG, JPEG, WebP или GIF.');
                  return;
                }
                insertNode(
                  imageElement({ name: image.name, size: image.size, type: image.type, alt: alt.trim() }),
                );
              }}
            >
              <Notice>
                Демо сохранит название, размер и подпись. Файл не загружается на сервер и не отображается как
                активное содержимое.
              </Notice>
              <FileDrop
                value={image}
                emptyTitle="Перетащите изображение сюда"
                typesText="PNG, JPEG, WebP или GIF"
                accept=".png,.jpg,.jpeg,.webp,.gif"
                onChange={(file) => {
                  if (file && !/\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
                    setDialogError('Выберите PNG, JPEG, WebP или GIF.');
                    setImage(null);
                    return;
                  }
                  setImage(file);
                  setDialogError('');
                }}
              />
              <Field label="Подпись изображения" error={dialogError}>
                <input
                  value={alt}
                  maxLength={240}
                  onChange={(event) => setAlt(event.target.value)}
                  placeholder="Краткое описание изображения"
                />
              </Field>
              <div className="modal-actions">
                <Button type="button" onClick={() => setDialog(null)}>
                  Отмена
                </Button>
                <Button type="submit" variant="primary">
                  Вставить изображение
                </Button>
              </div>
            </form>
          </Modal>,
          document.body,
        )}
    </div>
  );
}
