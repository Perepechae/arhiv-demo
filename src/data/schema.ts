import { z } from 'zod';

// Keep validation compatible with the strict static-site CSP; no eval/JIT probe.
z.config({ jitless: true });

const id = z.string().min(1).max(100);
const text = z.string().max(8000);
const date = z
  .string()
  .max(50)
  .refine((value) => Number.isFinite(Date.parse(value)), 'Некорректная дата');
export const workTypes = [
  'site',
  'article',
  'presentation',
  'image',
  'document',
  'pdf',
  'application',
  'game',
  'archive',
  'link',
  'other',
] as const;
export const statuses = [
  'ready',
  'pending',
  'checking',
  'blocked',
  'rejected',
  'draft',
  'uploading',
  'queued',
  'error',
] as const;
export const coverTypes = ['history', 'article', 'quiz', 'slides', 'design', 'algebra', 'generic'] as const;
export const fileSchema = z.object({
  name: z.string().max(240),
  size: z.number().nonnegative().max(1e12),
  type: z.string().max(200),
  digest: z.string().max(128).optional(),
});
export const versionSchema = z.object({
  id,
  number: z.number().int().positive(),
  date,
  authorId: id,
  note: text,
  file: fileSchema.optional(),
  status: z.enum(statuses),
});
export const workSchema = z.object({
  id,
  number: z.string().max(32),
  title: z.string().min(1).max(160),
  type: z.enum(workTypes),
  cover: z.enum(coverTypes),
  authors: z.array(id).max(500),
  groupId: id,
  catalogId: z.string().max(100),
  assignmentId: z.string().max(100),
  description: text,
  content: z.string().max(100000),
  comment: text,
  participantComments: z.record(id, text).default({}),
  status: z.enum(statuses),
  createdAt: date,
  updatedAt: date,
  favorite: z.boolean(),
  versions: z.array(versionSchema).min(1).max(100),
  activeVersion: id,
  updatesAllowed: z.boolean(),
  team: z.boolean(),
  joinAllowed: z.boolean(),
  updatePolicy: z.enum(['all', 'creator']),
  deletedAt: date.nullable(),
  trustedDemo: z.boolean(),
  url: z.string().max(2000),
});
export const studentSchema = z.object({
  id,
  name: z.string().min(1).max(120),
  groupId: id,
  login: z.string().max(100),
  code: z.string().max(100),
  revoked: z.boolean(),
});
export const assignmentSchema = z.object({
  id,
  title: z.string().min(1).max(160),
  description: text,
  catalogId: z.string().max(100),
  mode: z.enum(['individual', 'team', 'both']),
  newAllowed: z.boolean(),
  updatesAllowed: z.boolean(),
  joinAllowed: z.boolean(),
  updatePolicy: z.enum(['all', 'creator']),
  status: z.enum(['active', 'disabled', 'revoked']),
  createdAt: date,
});
export const stateSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().nonnegative(),
  navigation: z.object({ expandedCatalogIds: z.array(id).max(100) }).default({ expandedCatalogIds: [] }),
  works: z.array(workSchema).max(600),
  catalogs: z
    .array(z.object({ id, name: z.string().min(1).max(80), parentId: z.string().max(100) }))
    .max(100),
  groups: z.array(z.object({ id, name: z.string().min(1).max(80), description: text })).max(100),
  students: z.array(studentSchema).max(1000),
  assignments: z.array(assignmentSchema).max(100),
  events: z
    .array(
      z.object({
        id,
        title: text,
        detail: text,
        date,
        level: z.enum(['info', 'warning', 'error']),
        service: z.string().max(100),
        workId: z.string().max(100),
      }),
    )
    .max(1000),
  notifications: z
    .array(
      z.object({
        id,
        title: text,
        detail: text,
        date,
        read: z.boolean(),
        level: z.enum(['info', 'warning', 'error']),
      }),
    )
    .max(500),
  runtime: z
    .array(
      z.object({
        id,
        workId: id,
        versionId: id.optional(),
        versionNumber: z.number().int().positive().optional(),
        startedAt: z.number(),
        lastActivityAt: z.number(),
        endedAt: z.number().nullable(),
        status: z.enum(['running', 'stopped', 'error', 'idle']),
        environment: z.enum(['python', 'node']),
        note: text,
      }),
    )
    .max(200),
  pendingDeletes: z.array(z.object({ id, workIds: z.array(id), expiresAt: z.number() })).max(100),
  settings: z.object({
    name: z.string().min(1).max(80),
    twoFactor: z.boolean(),
    telegram: z.boolean(),
    notifyNew: z.boolean(),
    notifySecurity: z.boolean(),
    notifySystem: z.boolean(),
    notifyResources: z.boolean().default(true),
    notifyRecovery: z.boolean().default(true),
    gigaChat: z.boolean().default(false),
    lowStorage: z.boolean(),
    extraSession: z.boolean(),
  }),
});
export type WorkType = (typeof workTypes)[number];
export type WorkStatus = (typeof statuses)[number];
export type FileMeta = z.infer<typeof fileSchema>;
export type Work = z.infer<typeof workSchema>;
export type Version = z.infer<typeof versionSchema>;
export type Student = z.infer<typeof studentSchema>;
export type Assignment = z.infer<typeof assignmentSchema>;
export type DemoState = z.infer<typeof stateSchema>;
export const typeLabels: Record<WorkType, string> = {
  site: 'Сайт',
  article: 'Статья',
  presentation: 'Презентация',
  image: 'Изображение',
  document: 'Документ',
  pdf: 'PDF',
  application: 'Веб-приложение',
  game: 'Игра',
  archive: 'Архив',
  link: 'Ссылка',
  other: 'Другой файл',
};
export const statusLabels: Record<WorkStatus, string> = {
  ready: 'Одобрено',
  pending: 'Ожидает одобрения',
  checking: 'Проверяется',
  blocked: 'Заблокировано',
  rejected: 'Отклонено',
  draft: 'Черновик',
  uploading: 'Загружается',
  queued: 'В очереди',
  error: 'Ошибка',
};
