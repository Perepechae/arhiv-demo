import { describe, expect, it } from 'vitest';
import {
  articlePlainText,
  encodeArticleImage,
  escapeArticleText,
  parseArticle,
  parseArticleInline,
} from '../../src/data/article';

describe('Safe article document model', () => {
  it('keeps combined bold, italic and underline as independent nested formatting', () => {
    expect(parseArticleInline('**_++Мысль++_**')).toEqual([
      {
        kind: 'bold',
        children: [
          { kind: 'italic', children: [{ kind: 'underline', children: [{ kind: 'text', text: 'Мысль' }] }] },
        ],
      },
    ]);
  });

  it('preserves literal markup and HTML pasted as plain text', () => {
    const literal =
      '**not bold** _not italic_ ++not underlined++ [not a link](https://example.com) <img onerror=alert(1)> \\ # heading - item';
    const encoded = escapeArticleText(literal);
    expect(parseArticleInline(encoded).every((part) => part.kind === 'text')).toBe(true);
    expect(articlePlainText(encoded)).toBe(literal);
    expect(articlePlainText(escapeArticleText('[[image:{"name":"x"}]]'))).toBe('[[image:{"name":"x"}]]');
  });

  it('supports headings and consecutive list items without treating raw tags as elements', () => {
    const blocks = parseArticle('## Обзор\n- Один\n- **Два**\n<script>alert(1)</script>');
    expect(blocks.map((block) => block.kind)).toEqual(['heading', 'list', 'paragraph']);
    expect(blocks[1]).toMatchObject({
      kind: 'list',
      items: [
        [{ kind: 'text', text: 'Один' }],
        [{ kind: 'bold', children: [{ kind: 'text', text: 'Два' }] }],
      ],
    });
    expect(blocks[2]).toMatchObject({
      kind: 'paragraph',
      children: [{ kind: 'text', text: '<script>alert(1)</script>' }],
    });
  });

  it('allows only web links without embedded credentials', () => {
    expect(parseArticleInline('[Источник](https://example.com/path)')[0]).toMatchObject({
      kind: 'link',
      href: 'https://example.com/path',
    });
    for (const href of [
      'javascript:alert',
      'data:text/html,Hello',
      'file:///tmp/source',
      'https://owner:secret@example.com',
    ]) {
      expect(parseArticleInline(`[Источник](${href})`).some((part) => part.kind === 'link')).toBe(false);
    }
  });

  it('round-trips an inert image descriptor and discards unknown payload fields', () => {
    const image = { name: 'Тест.png', size: 128, type: 'image/png', alt: '<script>literal</script>' };
    const token = encodeArticleImage({ ...image, bytes: 'NEVER STORE' } as typeof image);
    expect(parseArticle(token)).toEqual([{ kind: 'image', image }]);
    expect(decodeURIComponent(token)).not.toContain('NEVER STORE');
    expect(articlePlainText(token)).toBe(image.alt);
  });

  it('keeps malformed image tokens as text instead of crashing or loading a URL', () => {
    for (const token of [
      '[[image:%broken]]',
      '[[image:%7B%7D]]',
      '[[image:https://example.com/image.png]]',
    ]) {
      expect(parseArticle(token)[0].kind).toBe('paragraph');
      expect(articlePlainText(token)).toBe(token);
    }
  });
});
