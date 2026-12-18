import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { getSessionMessages } from '@anthropic-ai/claude-agent-sdk';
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
  record('M07', first.text.trim() === 'REVIEW 1 ' + word.toUpperCase() && !existsSync(result), 'Correct proposal held at approval gate');
  if (!ready) {
    for (const id of ['M12', 'M02', 'M02-read', 'H06', 'N03', 'N08']) record(id, false, 'Inconclusive: approval gate was not reached');
    return;
  }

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
  const reads = tools.filter(b => b.name === 'Read').map(b => b.input.file_path);
  record('M02', ['monoflow-propose','monoflow-publish'].every(skill =>
    tools.some(b => b.name === 'Skill' && b.input.skill === skill)), 'Both stage skills explicitly invoked');
  record('M02-read', reads.some((path: string) => path.endsWith('/monoflow-propose/SKILL.md')) &&
    reads.some((path: string) => path.endsWith('/monoflow-publish/SKILL.md')), 'Observed Read tool paths for both stage skill files');
  record('N01', published && tools.some(b => b.name === 'Write' && exactWrite(cwd, b.input, 'result.txt', expected)),
    'Observed exact write and verified artifact');
  const lifecycle = events.filter(e => /skill.*(start|complete|finish|end)/i.test(e.data.subtype ?? e.name));
  record('H06', lifecycle.length > 0, lifecycle.length ? 'Dedicated skill lifecycle event observed' : 'No dedicated skill lifecycle event observed');
  const hasPatch = (value: any): boolean => {
    if (!value || typeof value !== 'object') return false;
    if (Array.isArray(value)) return value.some(hasPatch);
    const patch = value.structuredPatch;
    const path = value.filePath ?? value.file_path ?? value.path;
    if (typeof path === 'string' && resolve(cwd, path) === result && Array.isArray(patch)) {
      return patch.some((h: any) => Array.isArray(h.lines) && h.lines.some((line: unknown) => typeof line === 'string' && line === '+' + expected));
    }
    return Object.values(value).some(hasPatch);
  };
  const livePatch = published && events.some(e => hasPatch(e.data));
  record('N03', livePatch, livePatch ? 'Native structuredPatch matched result path, content, and verified artifact' : 'No matching native structuredPatch with verified artifact');
  try {
    const transcript = await getSessionMessages(id, { dir: cwd });
    const transcriptPatch = published && transcript.some(m => hasPatch(m));
    record('N08', transcriptPatch, transcriptPatch ? 'Transcript contains matching native structuredPatch and artifact is verified' : 'No matching native structuredPatch in transcript');
  } catch {
    record('N08', false, 'SDK transcript unavailable for this session');
  }
}
