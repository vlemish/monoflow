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
    expect(record).toHaveBeenCalledWith('F03', false, expect.any(String));
    expect(record).toHaveBeenCalledWith('F04', false, expect.any(String));
    expect(record).toHaveBeenCalledWith('F06', false, expect.any(String));
    expect(record).toHaveBeenCalledWith('F11', true, expect.any(String));
    expect(record).toHaveBeenCalledWith('L01', false, expect.any(String));
    expect(record).toHaveBeenCalledWith('L02', false, expect.any(String));
    expect(record).toHaveBeenCalledWith('L03', false, expect.any(String));
    expect(record).toHaveBeenCalledWith('L07', false, expect.any(String));
    expect(record).toHaveBeenCalledWith('G05', false, expect.any(String));
    expect(record).toHaveBeenCalledWith('G06', false, expect.any(String));
    for (const id of ['F19', 'F21', 'F23']) expect(record).toHaveBeenCalledWith(id, forwarded, expect.any(String));
    expect(record.mock.calls.some(([id, ok]) => id === 'F20' && ok)).toBe(forwarded);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

it('requires linked child deltas and separates child usage from the parent result', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'linked-'));
  const record = vi.fn();
  const usage = {input_tokens: 5, output_tokens: 2};
  const events = [
    {name:'assistant',data:{message:{usage,content:[{type:'tool_use',name:'Agent',id:'call'}]}}},
    {name:'assistant',data:{parent_tool_use_id:'call',message:{usage,content:[]}}},
    {name:'stream_event',data:{parent_tool_use_id:'call',event:{delta:{type:'text_delta',text:'decision'}}}},
    {name:'result',data:{session_id:'session',usage}},
  ];
  transcripts.clear();
  const client = {start: () => 'session', run: async () => ({text:''}), close:vi.fn(), resume:vi.fn()};
  const p = {cwd, record, events, client, other:async () => client} as unknown as ClaudeProbe;
  try {
    await agents(p);
    for (const id of ['F06','G05','G06']) expect(record).toHaveBeenCalledWith(id,true,expect.any(String));
    record.mockClear();
    events[2].data.parent_tool_use_id = 'other';
    events[3].data.usage = {input_tokens:10,output_tokens:4};
    await agents(p);
    for (const id of ['F06','G06']) expect(record).toHaveBeenCalledWith(id,false,expect.any(String));
  } finally { rmSync(cwd, {recursive:true,force:true}); }
});
