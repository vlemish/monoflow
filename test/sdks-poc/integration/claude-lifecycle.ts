import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { listSessions } from '@anthropic-ai/claude-agent-sdk';
import type { ClaudeProbe } from './claude-probe.js';

export async function lifecycle({ client, cwd, events, record, other }: ClaudeProbe) {
  const dirs = ['one', 'two', 'three'].map(name => join(cwd, name));
  await Promise.all(dirs.map(d => mkdir(d)));
  const ids = await Promise.all(dirs.map(d => client.start(d)));
  const markers = ids.map(() => randomUUID().slice(0, 8));
  const finished = new Set<string>();
  const work = Promise.allSettled(ids.map((id, i) => client.run(id, i === 0
    ? 'Write the numbers 1 to 80, one per line. No tools.' : 'Return only ' + markers[i], { tools: [] })
    .finally(() => finished.add(id))));
  const saw = (id: string, type: string) => events.some(e => e.data.session_id === id && e.name === type);
  for (let n = 0; n < 1500 && !finished.has(ids[0]) && !saw(ids[0], 'stream_event'); n++) await sleep(20);
  const interrupt = saw(ids[0], 'stream_event') && !finished.has(ids[0]);
  const overlapping = !finished.size && ids.every(id => saw(id, 'system') || saw(id, 'stream_event'));
  if (interrupt) await client.interrupt(ids[0]);
  const replies = await work;
  record('K05', overlapping, 'All three sessions produced events before any finished');
  record('E07', interrupt && replies[0].status === 'rejected', 'Client closed a streaming query before success');
  record('K07', replies.slice(1).every((r,i) => r.status === 'fulfilled' &&
    r.value.id === ids[i+1] && r.value.text.trim() === markers[i+1]), 'Separate sessions returned their own markers');
  record('D01', events.some(e => e.data.event?.delta?.type === 'text_delta'), 'Partial text events');
  record('G01', events.some(e => e.name === 'result' && e.data.usage?.output_tokens > 0 &&
    typeof e.data.usage.input_tokens === 'number'), 'Result input and output token counts');
  const listing = await listSessions({ dir: dirs[1] });
  record('C08', listing.some(s => s.sessionId === ids[1]), 'Persisted session discoverable by directory');
  const viewer = await other();
  await viewer.resume(ids[1], dirs[1]);
  record('C04-independent', (await viewer.history(ids[1])).some(text => text.trim() === markers[1]),
    'New client can retrieve the assistant marker');
}

export async function inspection({ cwd, client, record }: ClaudeProbe) {
  const dir = join(cwd, '.claude', 'skills', 'refresh-probe');
  await mkdir(dir, { recursive: true });
  const inspect = async (revision: string) => {
    await writeFile(join(dir, 'SKILL.md'), '---\nname: refresh-probe\ndescription: ' + revision + '\n---\nReturn OK.\n');
    return client.inspect(cwd);
  };
  const before = await inspect('First revision');
  const after = await inspect('Updated revision');
  record('B02', before.models.some(m => m.value && m.displayName), 'Model identifiers and names');
  record('F01', before.agents.length > 0, 'Agent definitions listed');
  record('H10', before.commands.some(c => c.name === 'refresh-probe' && c.description.includes('First revision')) &&
    after.commands.some(c => c.name === 'refresh-probe' && c.description.includes('Updated revision')),
    'New query sees edited skill description');
}
