import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
const sdk = vi.hoisted(() => ({ getSessionMessages: vi.fn() }));
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ getSessionMessages: sdk.getSessionMessages }));
import type { ClaudeProbe } from '../integration/claude-probe.js';
import { pipeline } from '../integration/claude-pipeline.js';
import { createPipeline } from '../harness/pipeline.mjs';

it('holds publication until a fresh client resumes and accepts exactly the approved artifact', async () => {
  sdk.getSessionMessages.mockResolvedValue([{ message: { content: [{ type: 'text', text: 'approved artifact' }] } }]);
  const fixture = createPipeline('claude');
  const cwd = fixture.root;
  const word = readFileSync(join(cwd, 'input.txt'), 'utf8').trim();
  const stamp = readFileSync(join(cwd, '.claude/skills/monoflow-publish/SKILL.md'), 'utf8').match(/stamp (\d+)/)![1];
  const record = vi.fn();
  const client = { start: () => 'id', close: vi.fn(),
    run: async (_id: string, prompt: string, opts: any) => {
      expect(opts.tools).not.toContain('Write');
      return { text: prompt === 'CHANGE lower' ? 'REVIEW 2 ' + word : 'REVIEW 1 ' + word.toUpperCase() };
    } };
  const next = { resume: vi.fn(), run: async (_id: string, prompt: string, opts: any) => {
    expect(client.close).toHaveBeenCalled();
    expect(next.resume).toHaveBeenCalledWith('id', cwd);
    expect(prompt).toBe('APPROVE 2');
    const content = word + ' ' + stamp;
    const file_path = join(cwd, 'result.txt');
    expect(existsSync(file_path)).toBe(false);
    expect((await opts.canUseTool('Write', {file_path: 'other.txt', content})).behavior).toBe('deny');
    expect((await opts.canUseTool('Write', {file_path, content})).behavior).toBe('allow');
    writeFileSync(file_path, content);
    return {text: 'DONE 2'};
  }};
  try {
    const events = [
      { name: 'assistant', data: { message: { content: [
        { type: 'tool_use', name: 'Skill', input: { skill: 'monoflow-publish' } },
        { type: 'tool_use', name: 'Write', input: { file_path: join(cwd, 'result.txt'), content: word + ' ' + stamp } },
      ] } } },
    ];
    await pipeline({ cwd, client, record, events, other: async () => next } as unknown as ClaudeProbe);
    expect(record).toHaveBeenCalledWith('M12', true, expect.any(String));
    expect(record).toHaveBeenCalledWith('M02', false, expect.any(String));
    expect(record).toHaveBeenCalledWith('M02-read', false, expect.any(String));
    expect(record).toHaveBeenCalledWith('M07', true, expect.any(String));
    expect(record).toHaveBeenCalledWith('H06', false, expect.stringContaining('No dedicated skill lifecycle event'));
    expect(record).toHaveBeenCalledWith('N03', false, expect.any(String));
    expect(record).toHaveBeenCalledWith('N08', false, expect.any(String));
  } finally { fixture.dispose(); }
});

it('accepts native structuredPatch evidence only when path, content, and artifact match', async () => {
  const fixture = createPipeline('claude');
  const cwd = fixture.root;
  const word = readFileSync(join(cwd, 'input.txt'), 'utf8').trim();
  const stamp = readFileSync(join(cwd, '.claude/skills/monoflow-publish/SKILL.md'), 'utf8').match(/stamp (\d+)/)![1];
  const artifact = word + ' ' + stamp;
  sdk.getSessionMessages.mockResolvedValue([{ message: { structuredPatch: [{ filePath: join(cwd, 'result.txt'), structuredPatch: [{ lines: ['+' + artifact] }] }] } }]);
  const record = vi.fn();
  const events = [{ name: 'file/patch', data: { filePath: join(cwd, 'result.txt'), structuredPatch: [{ lines: ['+' + artifact] }] } }];
  const client = { start: async () => 'id', close: vi.fn(), run: async (_id: string, prompt: string) => ({ text: prompt === 'CHANGE lower' ? 'REVIEW 2 ' + word : 'REVIEW 1 ' + word.toUpperCase() }) };
  const next = { resume: vi.fn(), run: async () => { writeFileSync(join(cwd, 'result.txt'), artifact); return { text: 'DONE 2' }; } };
  try {
    await pipeline({ cwd, client, record, events, other: async () => next } as unknown as ClaudeProbe);
    expect(record).toHaveBeenCalledWith('N03', true, expect.any(String));
    expect(record).toHaveBeenCalledWith('N08', true, expect.any(String));
  } finally { fixture.dispose(); }
});
