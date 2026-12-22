import * as z from 'zod/mini';
import { ConversationStatus, EntryKind, PermissionMode } from './session.constants.js';

export const provider = z.enum(['claude', 'codex']);

const effort = z.string().check(z.minLength(1));

export const modelOption = z.strictObject({
  id: z.string(),
  resolvedModel: z.optional(z.string()),
  efforts: z.array(effort),
  isDefault: z.boolean(),
  defaultEffort: z.optional(effort),
});

export type ModelOption = z.infer<typeof modelOption>;

export const settings = z
  .strictObject({
    model: z.string(), // empty means provider default
    effort: z.optional(effort),
    approvalsReviewer: z.optional(z.literal('auto_review')),
    permission: z.enum([
      PermissionMode.Default,
      PermissionMode.ReadOnly,
      PermissionMode.WorkspaceWrite,
    ]),
  })
  .check(
    z.refine(
      (value) => !value.approvalsReviewer || value.permission === PermissionMode.WorkspaceWrite,
    ),
  );

export const attachment = z.strictObject({
  path: z.string(),
  text: z.optional(z.string()),
  line: z.optional(z.number()),
});

export const draft = z.strictObject({ text: z.string(), attachments: z.array(attachment) });

export const entry = z.strictObject({
  kind: z.enum([
    EntryKind.User,
    EntryKind.Assistant,
    EntryKind.Tool,
    EntryKind.Error,
    EntryKind.Notice,
  ]),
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
  completedAt: z.optional(z.number()),
  provider,
  settings,
  draft,
  sessionId: z.optional(z.string()),
  entries: z.array(entry),
  status: z.enum([
    ConversationStatus.Idle,
    ConversationStatus.Running,
    ConversationStatus.Waiting,
    ConversationStatus.Interrupted,
    ConversationStatus.Failed,
  ]),
  approvals: z.array(approval),
});

export const gitContext = z.strictObject({
  repositoryRoot: z.string(),
  branch: z.string(),
  base: z.string(),
  worktree: z.optional(z.string()),
});

export type GitContext = z.infer<typeof gitContext>;

const baselineFile = z.strictObject({
  path: z.string(),
  previousPath: z.optional(z.string()),
  layer: z.enum(['staged', 'unstaged', 'untracked']),
  fingerprint: z.string(),
});

export type BaselineFile = z.infer<typeof baselineFile>;

const gitBaseline = z.strictObject({
  head: z.string(),
  capturedAt: z.number(),
  files: z.array(baselineFile),
  shared: z.optional(z.boolean()),
});

export type GitBaseline = z.infer<typeof gitBaseline>;

export const task = z.strictObject({
  id: z.string(),
  title: z.string(),
  root: z.string(),
  git: z.optional(gitContext),
  gitBaseline: z.optional(gitBaseline),
  references: z.array(z.string()),
  updated: z.number(),
  archived: z.optional(z.boolean()),
  conversations: z.array(conversation),
});

export type Task = z.infer<typeof task>;

export type Conversation = z.infer<typeof conversation>;

export type Entry = z.infer<typeof entry>;

export type Draft = z.infer<typeof draft>;

export type Settings = z.infer<typeof settings>;

export type Provider = z.infer<typeof provider>;

export type Attachment = z.infer<typeof attachment>;
