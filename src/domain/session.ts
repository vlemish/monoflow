import * as z from 'zod/mini';

export const provider = z.enum(['claude', 'codex']);

export const settings = z.strictObject({
  model: z.string(), // empty means provider default
  permission: z.enum(['default', 'read-only', 'workspace-write']),
});

export const attachment = z.strictObject({
  path: z.string(),
  text: z.optional(z.string()),
  line: z.optional(z.number()),
});

export const draft = z.strictObject({ text: z.string(), attachments: z.array(attachment) });

export const entry = z.strictObject({
  kind: z.enum(['user', 'assistant', 'tool', 'error', 'notice']),
  text: z.string(),
  title: z.optional(z.string()),
  files: z.optional(z.array(z.string())),
  attachments: z.optional(z.array(attachment)),
  turn: z.string(),
});

export const approval = z.strictObject({ id: z.string(), title: z.string(), detail: z.string() });

export const conversation = z.strictObject({
  id: z.string(),
  title: z.string(),
  provider,
  settings,
  draft,
  sessionId: z.optional(z.string()),
  entries: z.array(entry),
  status: z.enum(['idle', 'running', 'waiting', 'interrupted', 'failed']),
  approvals: z.array(approval),
});

export const task = z.strictObject({
  id: z.string(),
  title: z.string(),
  root: z.string(),
  references: z.array(z.string()),
  updated: z.number(),
  conversations: z.array(conversation),
});

export type Task = z.infer<typeof task>;

export type Conversation = z.infer<typeof conversation>;

export type Entry = z.infer<typeof entry>;

export type Draft = z.infer<typeof draft>;

export type Settings = z.infer<typeof settings>;

export type Provider = z.infer<typeof provider>;

export type Attachment = z.infer<typeof attachment>;
