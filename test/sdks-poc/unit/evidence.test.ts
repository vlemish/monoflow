import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createEvidence } from '../evidence.js';

describe('createEvidence', () => {
  it('writes sanitized events, per-scenario references, and an unverified outcome', () => {
    const base = mkdtempSync(join(tmpdir(), 'evidence-test-'));
    try {
      const evidence = createEvidence(base, 'codex');
      evidence.setVersion('sdk 1.2/<secret>');
      evidence.emit('in', 'tool/call', { text: 'secret token and arbitrary model output', inputTokens: 11, outputTokens: 5, threadId: 'private' });
      evidence.record('scenario one', 'inconclusive', 'not verified');
      evidence.emit('out', 'reply', { totalTokens: 16, text: 'private output' });
      evidence.record('scenario two', 'passed', 'available');
      const dir = evidence.finish();
      const events = readFileSync(join(dir, 'communication.jsonl'), 'utf8');
      const summary = readFileSync(join(dir, 'summary.json'), 'utf8');
      const report = readFileSync(join(dir, 'capabilities.md'), 'utf8');
      expect(events).not.toContain('secret');
      expect(events).toContain('"name":"tool/call"');
      expect(events).toContain('"inputTokens":11');
      expect(events).not.toContain('private');
      expect(summary).toContain('inconclusive');
      expect(summary).not.toContain('secret');
      expect(events).toContain('id-1');
      expect(report).toContain('communication.jsonl lines 1–1');
      expect(report).toContain('communication.jsonl lines 2–2');
      expect(report).toContain('scenario two**: available');
      expect(evidence.finish()).toBe(dir);
    } finally { rmSync(base, { recursive: true, force: true }); }
  });
});
