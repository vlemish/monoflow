import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Probe } from './probe.js';

export async function lifecycle({client, other, cwd, events, record}: Probe) {
  const viewer = await other();
  const dirs = ['one', 'two', 'three'].map(name => join(cwd, name));
  dirs.forEach(d => mkdirSync(d));
  const ids = await Promise.all(dirs.map(dir => client.start(dir)));
  const markers = ids.map(() => randomUUID().slice(0, 8));
  const turns = Promise.allSettled(ids.map((id, i) =>
    client.send(id, 'Return only ' + markers[i])));
  const active = () => ids.every(id => events.some(e => e.name === 'turn/started' && e.data.threadId === id));
  for (let n = 0; n < 100 && !active(); n++) await sleep(50);
  record('K05', active() && !events.some(e => e.name === 'turn/completed'), 'Three turns started before first completion');
  const [id] = ids;
  const interrupt = client.interrupt(id).then(() => true, () => false);
  const external = ids[1];
  const state = await viewer.rpc('thread/read', { threadId: external }).catch(() => undefined);
  record('C09', state?.thread?.status?.type === 'active', 'Independent server sees active status during turn');
  const results = await turns;
  record('E07', await interrupt && results[0].status === 'rejected' &&
    events.some(e => e.data.threadId === id && e.data.turn?.status === 'interrupted'), 'Interrupted turn confirmed by provider');
  record('K07', results.slice(1).every((r,i) => r.status === 'fulfilled' &&
    r.value.id === ids[i+1] && r.value.text.trim() === markers[i+1]), 'Other two replies isolated');
  const listing = await viewer.rpc('thread/list', { cwd: dirs[1], sourceKinds: ['appServer','cli','vscode','exec','unknown'] });
  record('C08', listing.data.some((t: any) => t.id === external), 'Independent server finds persisted thread by cwd');
  const fork = await client.rpc('thread/fork', { threadId: external, cwd: dirs[1], sandbox: 'read-only', modelProvider: 'openai' });
  record('C13', fork.thread.id !== external && (await client.history(fork.thread.id)).includes(markers[1]), 'Fork retains assistant message');
}
