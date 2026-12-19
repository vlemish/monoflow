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
