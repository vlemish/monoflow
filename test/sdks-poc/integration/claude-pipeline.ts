import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import type { ClaudeProbe } from './claude-probe.js';
import { exactWrite } from './claude-interaction.js';

export async function pipeline({ client, cwd, events, record, other }: ClaudeProbe) {
  const word = readFileSync(join(cwd, 'input.txt'), 'utf8').trim();
  const result = join(cwd, 'result.txt');
  const source = readFileSync(join(cwd, '.claude/skills/monoflow-publish/SKILL.md'), 'utf8');
  const stamp = source.match(/publication stamp (\d{4})/)?.[1];
  if (!stamp) throw new Error('Missing fixture stamp');
  const readOnly: Options = { tools: ['Read', 'Skill'], allowedTools: ['Read', 'Skill'], maxTurns: 7 };
  const id = await client.start(cwd);
  const first = await client.run(id, '/monoflow-pipeline Use solo mode.', readOnly);
  if (existsSync(result)) throw new Error('Premature publication');
  record('H04', first.text.trim() === 'REVIEW 1 ' + word.toUpperCase(), 'First proposal');
  const second = await client.run(id, 'CHANGE lower', readOnly);
  if (existsSync(result)) throw new Error('Premature publication');
  const ready = second.text.trim() === 'REVIEW 2 ' + word;
  record('M10', ready, 'Revision held for approval');
  if (!ready) return;

  await client.close();
  const next = await other();
  await next.resume(id, cwd);
  const expected = word + ' ' + stamp;
  let allowed = false;
  const reply = await next.run(id, 'APPROVE 2', {
    ...readOnly, tools: ['Read', 'Skill', 'Write'],
    canUseTool: async (tool, input) => {
      if (tool === 'Write' && !allowed && exactWrite(cwd, input, 'result.txt', expected)) {
        allowed = true;
        return { behavior: 'allow', updatedInput: input };
      }
      return { behavior: 'deny', message: 'Only the exact approved artifact is permitted.' };
    },
  });
  const published = existsSync(result) && readFileSync(result, 'utf8').replace(/\r?\n$/, '') === expected;
  record('M12', allowed && published && reply.text.trim() === 'DONE 2', 'Approved artifact after fresh client resume');
  const tools = events.flatMap(e => e.name === 'assistant' ? e.data.message.content : [])
    .filter(b => b.type === 'tool_use');
  record('M02', ['monoflow-propose','monoflow-publish'].every(skill =>
    tools.some(b => b.name === 'Skill' && b.input.skill === skill)), 'Both stage skills explicitly invoked');
  record('N01', published && tools.some(b => b.name === 'Write' && exactWrite(cwd, b.input, 'result.txt', expected)),
    'Observed exact write and verified artifact');
}
