import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Probe } from './probe.js';

export async function context({ client, cwd, events, record }: Probe) {
  const model = (await client.models()).find(id => id !== 'gpt-6-luna');
  const start = await client.rpc('thread/start', { cwd, model, modelProvider: 'openai', sandbox: 'read-only' });
  const threadId = start.thread.id;
  const marker = randomUUID().slice(0, 8);
  const file = await client.turn(threadId, [
    { type: 'text', text: 'Run cat input.txt once in this workspace. Reply with only the word you read.' },
    { type: 'mention', name: 'input.txt', path: join(cwd, 'input.txt') },
  ], { model: 'gpt-6-luna' });
  const reply = await client.turn(threadId, [
    { type: 'text', text: 'Return the previous word plus the exact marker string from this selection. Selection example.ts line 12: const marker = "' + marker + '";' },
  ], {
    model: 'gpt-6-luna',
    outputSchema: {
      type: 'object', properties: { word: { type: 'string' }, marker: { type: 'string' } },
      required: ['word', 'marker'], additionalProperties: false,
    },
  });
  const value = JSON.parse(reply.text);
  const state = await client.rpc('thread/resume', { threadId });
  record('B05', start.model !== 'gpt-6-luna' && state.model === 'gpt-6-luna', 'Turn model override reflected by resume');
  record('J04', value.marker === marker, 'Selection included as text');
  record('J03', file.text.trim() === readFileSync(join(cwd, 'input.txt'), 'utf8').trim(), 'Referenced workspace file read');
  record('P09', Object.keys(value).sort().join(',') === 'marker,word', 'Schema-constrained output keys');
  record('J09', events.some(e => e.data.item?.type === 'commandExecution' &&
    e.data.item.commandActions?.some((a: any) => a.type === 'read' && a.path?.endsWith('input.txt'))), 'Structured read command action');
}
