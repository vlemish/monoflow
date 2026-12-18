import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Probe } from './probe.js';

export async function pipeline({ client, cwd, events, record, other }: Probe) {
  const source = (name: string) => join(cwd, '.agents/skills', name, 'SKILL.md');
  const read = (path: string) => readFileSync(path, 'utf8').trim();
  const word = read(join(cwd, 'input.txt'));
  const stamp = read(source('monoflow-publish')).match(/publication stamp (\d{4})/)![1];
  const result = join(cwd, 'result.txt');
  const instructions = join(cwd, 'AGENTS.md');
  writeFileSync(instructions, 'Work only on this fixture. Make edits with apply_patch. No network.');
  const settings = { cwd, modelProvider: 'openai', model: 'gpt-6-luna', approvalPolicy: 'on-request', sandbox: 'workspace-write' };
  const start = await client.rpc('thread/start', settings);
  const id = start.thread.id;
  record('J10', start.instructionSources?.includes(instructions), 'Loaded local AGENTS.md');
  const first = await client.turn(id, [
    { type: 'text', text: 'Run $monoflow-pipeline in solo mode. Follow the exact response format.' },
    { type: 'skill', name: 'monoflow-pipeline', path: source('monoflow-pipeline') },
  ]);
  record('H04', first.text.trim() === 'REVIEW 1 ' + word.toUpperCase(), 'Structured skill input and proposal');
  if (existsSync(result)) throw new Error('Premature result');
  const revision = await client.send(id, 'CHANGE lower');
  const revised = revision.text.trim() === 'REVIEW 2 ' + word && !existsSync(result);
  record('M10', revised, 'Revised proposal without publication');
  if (!revised) return;
  await client.close();
  const next = await other();
  await next.rpc('thread/resume', { threadId: id, ...settings });
  const reply = await next.send(id, 'APPROVE 2');
  const correct = existsSync(result) && read(result) === word + ' ' + stamp;
  record('M12', correct && reply.text.trim() === 'DONE 2', 'Recovered pending review and published approved revision');
  const items = events.filter(e => e.name === 'item/completed').map(e => e.data.item);
  const changed = (item: any) => item.type === 'fileChange' && item.changes.some((c: any) =>
    [result, 'result.txt'].includes(c.path) && c.diff.includes(stamp));
  record('N03', correct && items.some(changed), 'Live result path and patch');
  const { thread } = await next.rpc('thread/read', { threadId: id, includeTurns: true });
  record('N08', thread.turns.at(-1).items.some(changed), 'Patch retained in approval turn history');
  record('H06', events.some(e => /skill.*(start|complete)/i.test(e.name)), 'Dedicated skill lifecycle notification');
  record('M02-read', ['monoflow-propose', 'monoflow-publish'].every(name =>
    items.some(i => i.type === 'commandExecution' && i.command.includes(name))), 'Both stage instruction files referenced in commands');
}
