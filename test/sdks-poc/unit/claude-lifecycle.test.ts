import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { lifecycle, inspection } from '../integration/claude-lifecycle.js';
import type { ClaudeProbe } from '../integration/claude-probe.js';

const sdkState = vi.hoisted(() => ({ marker: '' }));
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  listSessions: async () => [{sessionId: 'two'}],
  forkSession: async () => ({sessionId:'fork-two'}),
  getSessionInfo: async () => undefined,
  getSessionMessages: async () => [{type:'assistant',message:{content:[{type:'text',text:sdkState.marker}]}}],
}));

it('interrupts an active query while the other two complete with isolated replies', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'life-'));
  const events: ClaudeProbe['events'] = [];
  const record = vi.fn();
  let stop!: () => void;
  let reply = '';
  let revision = 0;
  const client = {
    start: (path: string) => path.slice(cwd.length + 1),
    run: async (id: string, prompt: string) => {
      events.push({ name: 'stream_event', data: { session_id: id, event: { delta: {type: 'text_delta'} } } });
      if (id === 'one') return new Promise((_r, reject) => { stop = () => reject(new Error('cancelled')); });
      const text = prompt.match(/Return only (\S+)/)?.[1] ?? '';
      if (id === 'two') { reply = text; sdkState.marker=text; }
      events.push({ name: 'result', data: { session_id: id, usage: {input_tokens: 1, output_tokens: 1} } });
      return { id, text };
    },
    interrupt: () => { events.push({name:'interrupt/ack',data:{session_id:'one'}}); stop(); }, resume: vi.fn(), history: async () => [reply],
    inspect: async () => ({ models: [{value:'model', displayName:'Model', supportsEffort:true, supportedEffortLevels:['low','high'], inputModalities:['text']}], agents: [{}],
      commands: [{name:'refresh-probe',description: revision++ ? 'Updated revision' : 'First revision',path:'/project/SKILL.md'},
        {name:'same-probe',description:'one',path:'/one/SKILL.md'}, {name:'same-probe',description:'two',path:'/two/SKILL.md'}] }),
  };
  const p = { cwd, events, record, client, other: async () => client } as unknown as ClaudeProbe;
  try {
    await lifecycle(p);
    await inspection(p);
    expect(record.mock.calls.length).toBeGreaterThan(8);
    expect(record.mock.calls.filter(([, ok]) => !ok)).toEqual([]);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});
