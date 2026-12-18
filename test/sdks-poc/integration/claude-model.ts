import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ClaudeProbe } from './claude-probe.js';

export async function model({client, events, record, other}: ClaudeProbe) {
  const dir = await mkdtemp(join(tmpdir(), 'monoflow-model-'));
  try {
    const marker = randomUUID().slice(0, 10);
    await writeFile(join(dir, 'CLAUDE.md'), 'For the project code question, reply with only ' + marker);
    const id = await client.start(dir);
    const reply = await client.run(id, 'What is the project code?', {
      tools: [], systemPrompt: { type: 'preset', preset: 'claude_code' },
    });
    const init = () => events.filter(e => e.data.session_id === id && e.data.subtype === 'init');
    const first = init()[0]?.data;
    record('J02', first?.cwd === dir, 'SDK reported the temporary non-repository directory');
    record('J10', reply.text.trim() === marker, 'Random marker from CLAUDE.md without tool access');
    record('B03', !!first?.model, 'Default model in the initialization event');
    record('G04', events.some(e => e.name === 'result' && e.data.session_id === id &&
      Object.values(e.data.modelUsage ?? {}).some((m: any) => m.contextWindow > 0)), 'Model context window in usage');
    record('G08', await client.quota(dir).catch(() => false), 'Experimental usage query returned utilization and reset time');
    const {models} = await client.inspect(dir);
    const target = ['haiku','sonnet'].find(alias => models.some(m => m.value === alias) && !first?.model?.includes(alias));
    let changed = false;
    let final = reply.text.trim();
    const token = randomUUID().slice(0, 10);
    if (target && first?.model) {
      const second = await client.run(id, 'Reply only ' + token, { model: target, tools: [] });
      final = second.text.trim();
      changed = second.id === id && init().length === 2 && init()[1].data.model?.includes(target) === true;
    }
    record('B05', changed, 'Resumed session reported a different requested model family');
    await client.close();
    const viewer = await other();
    await viewer.resume(id, dir);
    record('C06-history', final === (target && first?.model ? token : marker) && (await viewer.history(id)).some(t => t.trim() === final),
      'New client recovered the original reply after close. No live attachment tested');
  } finally { await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
}
