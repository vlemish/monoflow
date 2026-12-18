import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Probe } from './probe.js';

// Only target a child whose relationship to this fixture was established by the server.
export async function steer({ client, events, cwd, record }: Probe) {
  const parent = await client.start(cwd);
  let finished = false;
  const work = client.send(parent,
    'Spawn one gpt-6-luna medium read-only subagent. Instruct it to run sleep 5 once, then answer READY unless separately instructed. Wait for completion and return its answer only.')
    .finally(() => { finished = true; });
  try {
    let started;
    for (let n = 0; n < 400 && !finished; n++) {
      started = events.find(e => e.name === 'turn/started' && e.data.threadId !== parent);
      if (started) break;
      await sleep(100);
    }
    if (!started) return record('F08-active', false, 'No live child start event');
    const threadId = started.data.threadId;
    const expectedTurnId = started.data.turn.id;
    const { thread } = await client.rpc('thread/read', { threadId });
    if (thread.parentThreadId !== parent) throw new Error('Unexpected parent');
    const marker = randomUUID().slice(0, 8);
    const result = await client.rpc('turn/steer', {
      threadId, expectedTurnId, input: [{ type: 'text', text: 'Instead return only ' + marker }],
    }).catch(() => null);
    record('F08-steer', result?.turnId === expectedTurnId, 'Targeted steering accepted during child turn');
    await work;
    const messages = await client.history(threadId);
    record('F08-active', messages.some(m => m.trim() === marker), 'Private marker returned in child assistant message');
  } finally { await work; }
}
