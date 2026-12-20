import { describe, expect, it } from 'vitest';
import { ExtensionMessageSchema, WebviewMessageSchema } from './protocol.js';

describe('webview protocol', () => {
  it('accepts valid handshake messages', () => {
    expect(WebviewMessageSchema.parse({ type: 'ready', version: 1 }).type).toBe('ready');
    expect(WebviewMessageSchema.parse({ type: 'connected', version: 1 }).type).toBe('connected');
    expect(ExtensionMessageSchema.parse({ type: 'acknowledge', version: 1 }).type).toBe(
      'acknowledge',
    );
  });
  it('rejects malformed or extra fields in either direction', () => {
    expect(() => WebviewMessageSchema.parse({ type: 'ready', version: 2 })).toThrow();
    expect(() => WebviewMessageSchema.parse({ type: 'ready', version: 1, extra: true })).toThrow();
    expect(() =>
      ExtensionMessageSchema.parse({ type: 'acknowledge', version: 1, extra: true }),
    ).toThrow();
  });
});

it('keeps old settings valid and accepts explicit effort for a default model', () => {
  const save = {
    type: 'save',
    taskId: 'task',
    id: 'chat',
    settings: { model: '', permission: 'default' },
    draft: { text: 'Review', attachments: [] },
  };

  expect(WebviewMessageSchema.parse(save)).toEqual(save);
  expect(
    WebviewMessageSchema.parse({ ...save, settings: { ...save.settings, effort: 'high' } }),
  ).toMatchObject({ settings: { model: '', effort: 'high' } });
  expect(
    WebviewMessageSchema.safeParse({ ...save, settings: { ...save.settings, effort: '' } }).success,
  ).toBe(false);
});

it('validates repository defaults without accepting a draft or arbitrary permissions', () => {
  const defaults = {
    root: '/project',
    provider: 'codex',
    settings: { model: '', permission: 'read-only', effort: 'high' },
  };
  const message = { type: 'savePreferences', ...defaults };

  expect(WebviewMessageSchema.parse(message)).toEqual(message);
  expect(WebviewMessageSchema.safeParse({ ...message, draft: {} }).success).toBe(false);
  expect(
    WebviewMessageSchema.safeParse({
      ...message,
      settings: { model: '', permission: 'unknown' },
    }).success,
  ).toBe(false);
  expect(
    ExtensionMessageSchema.parse({
      type: 'snapshot',
      tasks: [],
      roots: ['/project'],
      preferences: [defaults],
    }),
  ).toMatchObject({ preferences: [defaults] });
});

it('accepts a provider refresh and requires both results when availability is known', () => {
  const snapshot = { type: 'snapshot', tasks: [], roots: [] };
  const providerAvailability = { codex: true, claude: false };

  expect(WebviewMessageSchema.safeParse({ type: 'refreshProviders' }).success).toBe(true);
  expect(ExtensionMessageSchema.safeParse(snapshot).success).toBe(true);
  expect(ExtensionMessageSchema.parse({ ...snapshot, providerAvailability })).toMatchObject({
    providerAvailability,
  });
  expect(
    ExtensionMessageSchema.safeParse({ ...snapshot, providerAvailability: { codex: true } })
      .success,
  ).toBe(false);
});
