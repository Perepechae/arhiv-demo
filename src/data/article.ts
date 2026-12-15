import { z } from 'zod';
import { safeUrl } from './operations';

export type ArticleInline =
  | { kind: 'text'; text: string }
  | { kind: 'bold' | 'italic' | 'underline'; children: ArticleInline[] }
  | { kind: 'link'; href: string; children: ArticleInline[] };

export const articleImageSchema = z.object({
  name: z.string().min(1).max(240),
  size: z
    .number()
    .nonnegative()
    .max(20 * 1024 * 1024),
  type: z.string().max(100),
  alt: z.string().max(240),
});
export type ArticleImage = z.infer<typeof articleImageSchema>;
export type ArticleBlock =
  | { kind: 'paragraph' | 'heading'; children: ArticleInline[] }
  | { kind: 'list'; items: ArticleInline[][] }
  | { kind: 'image'; image: ArticleImage };

export function escapeArticleText(value: string) {
  return value.replace(/[\\_*+#[\]-]/g, '\\$&');
}

// Text tokens only. Neither this parser nor its consumers interpret user HTML.
export function parseArticleInline(value: string, depth = 0): ArticleInline[] {
  if (depth >= 8) return [{ kind: 'text', text: value }];
  const pattern =
    /\\([\\_*+#[\]-])|\*\*((?:\\.|[^\\\n])+?)\*\*|_((?:\\.|[^_\\\n])+)_|\+\+((?:\\.|[^\\\n])+?)\+\+|\[((?:\\.|[^\]\\\n]){1,1000})\]\(([^)\s]{1,2000})\)/g;
  const result: ArticleInline[] = [];
  let end = 0;
  for (const match of value.matchAll(pattern)) {
    const start = match.index!;
    if (start > end) result.push({ kind: 'text', text: value.slice(end, start) });
    if (match[1]) result.push({ kind: 'text', text: match[1] });
    else if (match[2]) result.push({ kind: 'bold', children: parseArticleInline(match[2], depth + 1) });
    else if (match[3]) result.push({ kind: 'italic', children: parseArticleInline(match[3], depth + 1) });
    else if (match[4]) result.push({ kind: 'underline', children: parseArticleInline(match[4], depth + 1) });
    else {
      const href = safeUrl(match[6]);
      result.push(
        href
          ? { kind: 'link', href, children: parseArticleInline(match[5], depth + 1) }
          : { kind: 'text', text: match[0] },
      );
    }
    end = start + match[0].length;
  }
  if (end < value.length || !result.length) result.push({ kind: 'text', text: value.slice(end) });
  return result;
}

export function encodeArticleImage(image: ArticleImage) {
  return `[[image:${encodeURIComponent(JSON.stringify(articleImageSchema.parse(image)))}]]`;
}

export function parseArticle(value: string): ArticleBlock[] {
  const blocks: ArticleBlock[] = [];
  for (const line of value.slice(0, 100000).split('\n')) {
    if (line.startsWith('[[image:') && line.endsWith(']]')) {
      try {
        const image = articleImageSchema.parse(JSON.parse(decodeURIComponent(line.slice(8, -2))));
        blocks.push({ kind: 'image', image });
        continue;
      } catch {
        // Malformed metadata stays visible as literal text.
      }
    }
    if (line.startsWith('- ')) {
      const previous = blocks.at(-1);
      if (previous?.kind === 'list') previous.items.push(parseArticleInline(line.slice(2)));
      else blocks.push({ kind: 'list', items: [parseArticleInline(line.slice(2))] });
    } else
      blocks.push({
        kind: line.startsWith('## ') ? 'heading' : 'paragraph',
        children: parseArticleInline(line.startsWith('## ') ? line.slice(3) : line),
      });
  }
  return blocks;
}

export function articlePlainText(value: string): string {
  const plain = (nodes: ArticleInline[]): string =>
    nodes.map((node) => (node.kind === 'text' ? node.text : plain(node.children))).join('');
  return parseArticle(value)
    .map((block) =>
      block.kind === 'image'
        ? block.image.alt || block.image.name
        : block.kind === 'list'
          ? block.items.map(plain).join('\n')
          : plain(block.children),
    )
    .join('\n');
}
