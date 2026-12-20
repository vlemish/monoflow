import * as z from 'zod/mini';
import {
  attachment,
  draft,
  gitContext,
  modelOption,
  provider,
  settings,
  task,
} from '../domain/session.js';

const gitOptions = z.strictObject({
  root: z.string(),
  repositoryRoot: z.string(),
  branches: z.array(z.string()),
  bases: z.array(z.string()),
  current: z.optional(z.string()),
  defaultBase: z.optional(z.string()),
  worktrees: z.array(z.strictObject({ path: z.string(), branch: z.string() })),
  error: z.optional(z.string()),
});

export type GitOptions = z.infer<typeof gitOptions>;

const version = z.literal(1);

const conversationTarget = { taskId: z.string(), id: z.string() };

const conversationInput = { provider, settings, draft };

const repositoryPreferences = z.strictObject({ root: z.string(), provider, settings });

export type RepositoryPreferences = z.infer<typeof repositoryPreferences>;

export const WebviewMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('refreshProviders') }),
  z.strictObject({ type: z.literal('gitOptions'), root: z.string() }),
  z.strictObject({ type: z.literal('changeGit'), taskId: z.string(), git: gitContext }),
  z.strictObject({ type: z.literal('models'), provider, root: z.string() }),
  z.strictObject({ type: z.literal('savePreferences'), root: z.string(), provider, settings }),
  z.strictObject({ type: z.literal('ready'), version }),
  z.strictObject({ type: z.literal('connected'), version }),
  z.strictObject({
    type: z.literal('create'),
    git: z.optional(gitContext),
    root: z.string(),
    title: z.string(),
    references: z.array(z.string()),
    ...conversationInput,
  }),
  z.strictObject({ type: z.literal('rename'), taskId: z.string() }),
  z.strictObject({ type: z.literal('archive'), taskId: z.string() }),
  z.strictObject({ type: z.literal('restore'), taskId: z.string() }),
  z.strictObject({ type: z.literal('add'), taskId: z.string(), ...conversationInput }),
  z.strictObject({ type: z.literal('open'), taskId: z.string(), id: z.optional(z.string()) }),
  z.strictObject({ type: z.literal('send'), ...conversationTarget, draft, settings }),
  z.strictObject({ type: z.literal('save'), ...conversationTarget, draft, settings }),
  z.strictObject({ type: z.literal('stop'), ...conversationTarget }),
  z.strictObject({
    type: z.literal('answer'),
    ...conversationTarget,
    approvalId: z.string(),
    allow: z.boolean(),
  }),
  z.strictObject({ type: z.literal('files'), root: z.string(), query: z.string() }),
  z.strictObject({ type: z.literal('attach'), root: z.string(), selection: z.boolean() }),
  z.strictObject({
    type: z.literal('file'),
    root: z.string(),
    path: z.string(),
    line: z.optional(z.number()),
  }),
  z.strictObject({ type: z.literal('link'), url: z.string() }),
]);

export const ExtensionMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('gitOptions'),
    options: gitOptions,
  }),
  z.strictObject({
    type: z.literal('models'),
    provider,
    root: z.string(),
    models: z.array(modelOption),
  }),
  z.strictObject({ type: z.literal('restoreDraft'), id: z.string(), draft }),
  z.strictObject({ type: z.literal('created') }),
  z.strictObject({ type: z.literal('acknowledge'), version }),
  z.strictObject({
    type: z.literal('snapshot'),
    tasks: z.array(task),
    providerAvailability: z.optional(z.strictObject({ codex: z.boolean(), claude: z.boolean() })),
    roots: z.array(z.string()),
    createRequest: z.optional(z.number()),
    taskId: z.optional(z.string()),
    id: z.optional(z.string()),
    root: z.optional(z.string()),
    preferences: z.optional(z.array(repositoryPreferences)),
  }),
  z.strictObject({
    type: z.literal('files'),
    root: z.string(),
    query: z.string(),
    paths: z.array(z.string()),
  }),
  z.strictObject({ type: z.literal('attached'), root: z.string(), attachment }),
  z.strictObject({ type: z.literal('error'), text: z.string() }),
]);

export type WebviewMessage = z.infer<typeof WebviewMessageSchema>;

export type ExtensionMessage = z.infer<typeof ExtensionMessageSchema>;
