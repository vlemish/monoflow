import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { command, permissions, context, mcp, clarification } from '../integration/claude-interaction.js';
import type { ClaudeProbe } from '../integration/claude-probe.js';

it('requires evidence for successful interactions and restricts writes to fixture data', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'interaction-'));
  const record = vi.fn();
  writeFileSync(join(cwd, 'input.txt'), 'word');
  const client = {
    start: () => 'session',
    async run(id: string, prompt: string, options: any) {
      const decide = options.canUseTool;
      if (options.tools.includes('Write')) {
        const [, file_path, content] = prompt.match(/create (\w+.txt) containing only (\w+)/)!;
        expect((await decide('Write', { file_path: '../allow.txt', content })).behavior).toBe('deny');
        expect((await decide('Write', { file_path, content: 'wrong' })).behavior).toBe('deny');
        expect((await decide('Bash', {})).behavior).toBe('deny');
        if ((await decide('Write', { file_path, content })).behavior === 'allow') writeFileSync(join(cwd, file_path), content);
      }
      if (options.tools.includes('AskUserQuestion')) {
        const { updatedInput } = await decide('AskUserQuestion', { questions: [{ question: 'Which?' }] });
        return { id, text: updatedInput.answers['Which?'] };
      }
      if (options.mcpServers) expect(existsSync(options.mcpServers.fixture.args[0])).toBe(true);
      return { id, text: 'ok' };
    },
  };
  const p = { cwd, record, client, events: [] } as unknown as ClaudeProbe;
  try {
    await permissions(p);
    await clarification(p);
    await context(p);
    await mcp(p);
    expect(record.mock.calls.filter(([,ok]) => ok).map(([id]) => id)).toEqual(['E04','E03','E05']);
    expect(record).toHaveBeenCalledWith('P04', false, expect.any(String));
    expect(record).toHaveBeenCalledWith('P09', false, expect.any(String));
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

it.each([true, false])('requires a runtime approval event distinct from the callback, waiting=%s', async waiting => {
  const record = vi.fn();
  const cwd = mkdtempSync(join(tmpdir(), 'pending-'));
  const events: ClaudeProbe['events'] = [];
  const client = {
    start: () => 'session',
    async run(id: string, prompt: string, options: any) {
      if (waiting) events.push({name:'system', data:{session_id:id,subtype:'session_state_changed',state:'requires_action'}});
      const decision = await options.canUseTool('Bash', {command:prompt.split('`')[1]});
      expect(decision.behavior).toBe('deny');
      return { id, text:'DENIED' };
    },
  };
  try {
    await command({client, cwd, record, events} as unknown as ClaudeProbe);
    expect(record).toHaveBeenCalledWith('E01', true, expect.any(String));
    expect(record).toHaveBeenCalledWith('E10', waiting, expect.any(String));
    expect(record).toHaveBeenCalledWith('C09', false, expect.any(String));
  } finally { rmSync(cwd, {recursive:true,force:true}); }
});
