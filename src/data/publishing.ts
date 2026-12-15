import { z } from 'zod';
import { fileSchema, workTypes } from './schema';

export const PUBLISHING_KEY = 'arhiv-demo:publishing:v1';
export const PUBLISHING_EVENT = 'arhiv-demo:publishing-change';
export const COMPOSER_KEYS = {
  file: 'arhiv-demo:composer:file',
  article: 'arhiv-demo:composer:article',
} as const;
const memory = new Map<string, string>();
const memoryOnly = new Set<string>();

export const composerSchema = z.object({
  version: z.literal(1),
  source: z.enum(['file', 'link', 'article']),
  file: fileSchema.nullable(),
  url: z.string().max(2000),
  verifiedUrl: z.string().max(2000),
  title: z.string().max(160),
  description: z.string().max(8000),
  content: z.string().max(100000),
  type: z.enum(workTypes),
  author: z.string().max(100),
  group: z.string().max(100),
  catalog: z.string().max(100),
  step: z.union([z.literal(1), z.literal(2)]),
  scenario: z.enum(['success', 'missing-index']),
  activeJobId: z.string().max(100).default(''),
});
export type ComposerDraft = z.infer<typeof composerSchema>;
export const publicationSchema = z.object({
  id: z.string().regex(/^work-publication-[0-9a-f-]{36}$/),
  form: composerSchema,
  mode: z.enum(['file', 'article']),
  startedAt: z.number().finite().nonnegative(),
  duration: z.literal(1800),
  draft: z.boolean(),
  status: z.enum(['pending', 'success', 'failed']),
  error: z.string().max(1000),
});
export type Publication = z.infer<typeof publicationSchema>;

function read(key: string) {
  if (memoryOnly.has(key)) return memory.get(key) || null;
  try {
    return localStorage.getItem(key);
  } catch {
    return memory.get(key) || null;
  }
}
function write(key: string, value: string) {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
    memoryOnly.delete(key);
    return true;
  } catch {
    memoryOnly.add(key);
    return false;
  }
}
export function readComposer(mode: 'file' | 'article'): ComposerDraft | null {
  const raw = read(COMPOSER_KEYS[mode]);
  if (!raw) return null;
  try {
    return composerSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}
export function writeComposer(mode: 'file' | 'article', form: ComposerDraft) {
  return write(COMPOSER_KEYS[mode], JSON.stringify(composerSchema.parse(form)));
}
export function clearComposer(mode: 'file' | 'article', jobId: string) {
  if (readComposer(mode)?.activeJobId !== jobId) return;
  memory.delete(COMPOSER_KEYS[mode]);
  memoryOnly.delete(COMPOSER_KEYS[mode]);
  try {
    localStorage.removeItem(COMPOSER_KEYS[mode]);
  } catch {
    /* Memory-only fallback. */
  }
}
export function readPublications(): Publication[] {
  const raw = read(PUBLISHING_KEY);
  if (!raw) return [];
  try {
    const values: unknown = JSON.parse(raw);
    if (!Array.isArray(values)) return [];
    return values.slice(-80).flatMap((value) => {
      const parsed = publicationSchema.safeParse(value);
      return parsed.success ? [parsed.data] : [];
    });
  } catch {
    return [];
  }
}
export function writePublications(jobs: Publication[]) {
  const safe = jobs.map((job) => publicationSchema.parse(job));
  const pending = safe.filter((job) => job.status === 'pending');
  const finished = safe.filter((job) => job.status !== 'pending').slice(-40);
  const saved = write(PUBLISHING_KEY, JSON.stringify([...finished, ...pending]));
  window.dispatchEvent(new Event(PUBLISHING_EVENT));
  return saved;
}
export function createPublication(
  mode: 'file' | 'article',
  form: ComposerDraft,
  draft: boolean,
): Publication {
  const jobs = readPublications();
  const existing = jobs.find((job) => job.id === form.activeJobId && job.status === 'pending');
  if (existing) return existing;
  if (jobs.filter((job) => job.status === 'pending').length >= 5)
    throw new Error(
      'В демонстрации одновременно могут готовиться до пяти работ. Дождитесь завершения публикации.',
    );
  const job: Publication = {
    id: 'work-publication-' + crypto.randomUUID(),
    form: composerSchema.parse({ ...form, activeJobId: '' }),
    mode,
    startedAt: Date.now(),
    duration: 1800,
    draft,
    status: 'pending',
    error: '',
  };
  writeComposer(mode, { ...form, activeJobId: job.id });
  writePublications([...jobs, job]);
  return job;
}

export function clearPublishingMemory() {
  memory.clear();
  memoryOnly.clear();
  window.dispatchEvent(new Event(PUBLISHING_EVENT));
}
