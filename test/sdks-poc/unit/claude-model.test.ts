import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import type { ClaudeProbe } from '../integration/claude-probe.js';
import { model } from '../integration/claude-model.js';

it.each([true,false])('checks the observed model, file marker and saved reply, evidence=%s', async ok => {
  const events: ClaudeProbe['events'] = [];
  const record = vi.fn();
  let dir = '', marker = '';
  const client = {
    start(cwd: string) { dir = cwd; return 'session'; },
    inspect: async () => ({models:[{value:'haiku'}]}),
    quota: async () => ok,
    close: vi.fn(), resume: vi.fn(), history: async () => ok ? [marker] : [],
    run(id: string, prompt: string, opts: any) {
      marker = readFileSync(join(dir,'CLAUDE.md'),'utf8').split(' ').at(-1)!;
      expect(prompt).not.toContain(marker);
      if (opts.model) marker = prompt.split(' ').at(-1)!;
      expect(opts.tools).toEqual([]);
      events.push({name:'system',data:{subtype:'init',session_id:id,cwd:dir,
        model: ok && opts.model ? 'claude-haiku' : 'claude-sonnet'}});
      events.push({name:'result',data:{session_id:id,modelUsage:ok ? {model:{contextWindow:100}} : {}}});
      return {id,text:ok ? marker : 'unknown'};
    },
  };
  await model({client, events, record, other:async () => client} as unknown as ClaudeProbe);
  expect(existsSync(dir)).toBe(false);
  for (const id of ['J10','G04','G08','B05','C06-history']) expect(record).toHaveBeenCalledWith(id,ok,expect.any(String));
});
