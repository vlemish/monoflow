import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { agents } from '../integration/claude-agents.js';
import type { ClaudeProbe } from '../integration/claude-probe.js';

const transcripts = vi.hoisted(() => new Map<string, string[]>());
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  listSubagents: async () => [...transcripts.keys()],
  getSubagentMessages: async (_id: string, child: string) =>
    transcripts.get(child)?.map(content => ({ type: 'assistant', message: { content } })),
}));

it.each([true, false])('requires child transcript evidence, forwarded=%s', async forwarded => {
  const cwd = mkdtempSync(join(tmpdir(), 'mediated-'));
  transcripts.clear();
  const record = vi.fn();
  const client = {
    start: () => 'session', close: vi.fn(),
    run: async () => {
      for (const name of ['alpha','beta']) {
        transcripts.set(name, ['DECIDE ' + readFileSync(join(cwd, name + '.txt'), 'utf8')]);
      }
      return { text: [...transcripts.values()].flat().join('\n') };
    },
  };
  const next = {
    resume: vi.fn(),
    run: async (_id: string, prompt: string) => {
      expect(next.resume).toHaveBeenCalledWith('session', cwd);
      const text = prompt.match(/(REVISED|DONE) [\da-f]+/)![0];
      if (forwarded) transcripts.get('alpha')!.push(text);
      return { text };
    },
  };
  try {
    await agents({ client, cwd, other: async () => next, events: [], record } as unknown as ClaudeProbe, true);
    expect(record).toHaveBeenCalledWith('F17', true, expect.any(String));
    for (const id of ['F19', 'F21', 'F23']) expect(record).toHaveBeenCalledWith(id, forwarded, expect.any(String));
    expect(record.mock.calls.some(([id, ok]) => id === 'F20' && ok)).toBe(forwarded);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});
