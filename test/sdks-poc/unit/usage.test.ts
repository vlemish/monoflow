import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { summarizeCodexUsage } from '../usage.js';

it('Q03 counts a replayed Codex usage sample only once after resume', () => {
  const file = new URL('../fixtures/events/codex-resume.jsonl', import.meta.url);
  const events = readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  expect(events.filter(e => e.name === 'thread/tokenUsage/updated')).toHaveLength(3);
  expect(summarizeCodexUsage(events)).toEqual({
    turns: 2, inputTokens: 15465 + 15561, outputTokens: 75 + 29,
  });
});

it('keeps the latest valid sample per thread and turn', () => {
  const sample = {
    direction: 'in', name: 'thread/tokenUsage/updated', threadId: 'a', turnId: '1',
    inputTokens: 10, outputTokens: 2,
  };
  expect(summarizeCodexUsage([
    sample, { ...sample, outputTokens: 4 }, { ...sample, threadId: 'b' },
    null, {}, { ...sample, outputTokens: -1 }, { ...sample, direction: 'out' },
  ])).toEqual({ turns: 2, inputTokens: 20, outputTokens: 6 });
});
