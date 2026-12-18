import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getSubagentMessages, listSubagents, type Options } from '@anthropic-ai/claude-agent-sdk';
import type { ClaudeProbe } from './claude-probe.js';

const marker = () => randomUUID().slice(0, 8);
const readOnly: Options = {
  tools: ['Agent', 'SendMessage', 'Read'], allowedTools: ['Agent', 'SendMessage', 'Read'],
  maxTurns: 6, forwardSubagentText: true,
  agents: { reviewer: { description: 'Review one assigned fixture.', tools: ['Read'],
    prompt: 'Read only the assigned file. Return the requested one-line decision or revision. No delegation.' } },
};

async function replies(id: string, child: string, dir: string) {
  const history = await getSubagentMessages(id, child, { dir });
  return history.flatMap(m => {
    if (m.type !== 'assistant') return [];
    const content = (m.message as { content: unknown }).content;
    if (typeof content === 'string') return [content.trim()];
    return Array.isArray(content) ? content.filter(b => b.type === 'text').map(b => String(b.text).trim()) : [];
  });
}

// The parent sees only the file names. Require the child's own assistant response
// as well as the parent's relay, even when the parent has the right answer.
export async function agents({client, cwd, other, events, record}: ClaudeProbe, parallel = false) {
  const labels = parallel ? ['alpha','beta'] : ['alpha'];
  const codes = labels.map(() => marker());
  labels.forEach((name,i) => writeFileSync(join(cwd, name + '.txt'), codes[i]));
  const id = await client.start(cwd);
  const live = new Set<string>();
  const started = new Set<string>();
  let overlap = false;
  const instrumented: Options = {
    ...readOnly,
    hooks: {
      SubagentStart: [{ hooks: [async input => {
        if (input.hook_event_name === 'SubagentStart') {
          started.add(input.agent_id);
          live.add(input.agent_id);
          overlap ||= live.size > 1;
        }
        return {};
      }] }],
      SubagentStop: [{ hooks: [async input => {
        if (input.hook_event_name === 'SubagentStop') live.delete(input.agent_id);
        return {};
      }] }],
    },
  };
  const parent = await client.run(id, 'Act as orchestrator. Spawn one reviewer subagent per file ' +
    labels.map(l => l + '.txt').join(', ') + '. Run them concurrently. Each reviewer reads its own file and ' +
    'returns only DECIDE <word from file>. Do not read files yourself. Relay each decision verbatim, then stop. ' +
    'Keep the child IDs for later follow-up.', instrumented);
  const children = await listSubagents(id, { dir: cwd });
  const histories = await Promise.all(children.map(child => replies(id, child, cwd)));
  const targets = codes.map(code => children[histories.findIndex(lines => lines.includes('DECIDE ' + code))]);
  const found = targets.every(Boolean) && new Set(targets).size === labels.length;
  record('P07', started.size > 0 && !live.size, 'Agent start and stop hooks');
  if (parallel) record('F12', overlap, 'Overlapping subagent lifetimes');
  record('F03', children.length === labels.length, 'Expected number of persisted child IDs');
  record('F10', found, 'Child transcripts contain distinct decision markers');
  record('F06', events.some(e => e.data.parent_tool_use_id && e.name === 'assistant' &&
    e.data.message.content.some((b: any) => b.type === 'text')), 'Live forwarded child text');
  record('G05', events.some(e => e.data.subtype === 'task_notification' &&
    typeof e.data.usage?.total_tokens === 'number'), 'Child task token counter');
  const relayed = found && codes.every(code => parent.text.includes('DECIDE ' + code));
  record(parallel ? 'F17' : 'F16', relayed, 'Parent relayed each verified child decision');
  if (!relayed) return;

  await client.close();
  const next = await other();
  await next.resume(id, cwd);
  const change = marker();
  const revision = await next.run(id, 'Send feedback only to the original alpha reviewer. Resume that same agent. ' +
    'Have it reply only REVISED ' + change + '. Relay the reply exactly. Do not spawn a replacement.', readOnly);
  const updated = await replies(id, targets[0], cwd);
  const same = updated.includes('REVISED ' + change);
  record('F19', same, 'Original child returned the new feedback marker');
  record('F21', same && revision.text.trim() === 'REVISED ' + change, 'Parent relayed revision after restart');
  if (parallel) {
    const beta = await replies(id, targets[1], cwd);
    record('F23', same && beta.length > 0 && !beta.some(text => text.includes(change)), 'Only intended child returned feedback marker');
  }
  if (!same) return;
  const approval = marker();
  const completed = await next.run(id, 'Approve the revision. Ask the same alpha reviewer to reply only DONE ' +
    approval + '. Relay verbatim. No new agents.', readOnly);
  const final = await replies(id, targets[0], cwd);
  record('F20', final.includes('DONE ' + approval) && completed.text.trim() === 'DONE ' + approval,
    'Same child continued after approval and parent relayed completion');
}
