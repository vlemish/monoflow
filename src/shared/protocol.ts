import * as z from 'zod/mini';
import { attachment, draft, provider, settings, task } from '../domain/session.js';
const version = z.literal(1);
const target = { taskId: z.string(), id: z.string() };
const start = { provider, settings, draft };
export const WebviewMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('models'), provider, root: z.string() }),
  z.strictObject({ type: z.literal('ready'), version }),
  z.strictObject({ type: z.literal('connected'), version }),
  z.strictObject({
    type: z.literal('create'),
    root: z.string(),
    title: z.string(),
    references: z.array(z.string()),
    ...start,
  }),
  z.strictObject({ type: z.literal('add'), taskId: z.string(), ...start }),
  z.strictObject({ type: z.literal('open'), taskId: z.string(), id: z.optional(z.string()) }),
  z.strictObject({ type: z.literal('send'), ...target, draft, settings }),
  z.strictObject({ type: z.literal('save'), ...target, draft, settings }),
  z.strictObject({ type: z.literal('stop'), ...target }),
  z.strictObject({
    type: z.literal('answer'),
    ...target,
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
  z.strictObject({ type: z.literal('models'), provider, models: z.array(z.string()) }),
  z.strictObject({ type: z.literal('acknowledge'), version }),
  z.strictObject({
    type: z.literal('snapshot'),
    tasks: z.array(task),
    roots: z.array(z.string()),
    taskId: z.optional(z.string()),
    id: z.optional(z.string()),
    root: z.optional(z.string()),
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
