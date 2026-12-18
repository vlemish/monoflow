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
  return repliesFromMessages(await getSubagentMessages(id, child, { dir }));
}
function repliesFromMessages(messages: any[]) {
  return messages.flatMap(m => {
    if (m.type !== 'assistant') return [];
    const content = (m.message as { content: unknown }).content;
    if (typeof content === 'string') return [content.trim()];
    return Array.isArray(content) ? content.filter((b: any) => b.type === 'text').map((b: any) => String(b.text).trim()) : [];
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
  const transcripts = await Promise.all(children.map(child => getSubagentMessages(id, child, {dir: cwd})));
  const histories = transcripts.map(repliesFromMessages);
  const targets = codes.map(code => children[histories.findIndex(lines => lines.includes('DECIDE ' + code))]);
  const found = targets.every(Boolean) && new Set(targets).size === labels.length;
  record('P07', started.size > 0 && !live.size, 'Agent start and stop hooks');
  if (parallel) record('F12', overlap, 'Overlapping subagent lifetimes');
  const agentBlocks = events.flatMap(e => Array.isArray(e.data?.message?.content) ? e.data.message.content : [])
    .filter((b: any) => b.type === 'tool_use' && b.name === 'Agent');
  const agentIds = new Set(agentBlocks.map((b: any) => b.id).filter(Boolean));
  const parentItems = events.flatMap(e => Array.isArray(e.data?.message?.content) ? e.data.message.content : []);
  const idsInParent = targets.every(child => !!child && parentItems.some((b: any) => b.type === 'tool_result' &&
    agentIds.has(b.tool_use_id) && JSON.stringify(b).includes(child)));
  record('F03', idsInParent, idsInParent ? 'Child IDs appear in parent Agent results' : 'Parent history does not expose child IDs');
  const childMeta = targets.map(target => transcripts[children.indexOf(target)] ?? []);
  const parentLinked = targets.every((target, i) => !!target && childMeta[i].some((m: any) =>
    (m.parent_tool_use_id && agentIds.has(m.parent_tool_use_id)) || m.parentSessionId === id || m.parent_session_id === id));
  record('F04', parentLinked, 'Child metadata identifies its parent relationship');
  record('F10', found, 'Child transcripts contain distinct decision markers');
  record('F06', events.some(e => e.name === 'stream_event' && agentIds.has(e.data.parent_tool_use_id) &&
    e.data.event?.delta?.type === 'text_delta' && e.data.event.delta.text), 'Child text delta linked to an Agent call');
  const valid = (u: any) => Number.isInteger(u?.input_tokens) && Number.isInteger(u?.output_tokens) && u.output_tokens > 0;
  const samples = events.filter(e => e.name === 'assistant' && valid(e.data.message?.usage));
  const parentSamples = samples.filter(e => !e.data.parent_tool_use_id).map(e => e.data.message.usage);
  const distinct = parentSamples.length > 0 && samples.some(e => agentIds.has(e.data.parent_tool_use_id));
  record('G05', distinct, 'Separate parent and linked child usage samples');
  const total = events.find(e => e.name === 'result' && e.data.session_id === id)?.data.usage;
  record('G06', distinct && valid(total) && ['input_tokens', 'output_tokens'].every(key =>
    total[key] === parentSamples.reduce((n, u) => n + u[key], 0)), 'Parent totals match parent-only input and output samples');
  const roleCalls = agentBlocks.map((b: any) => b.input ?? {});
  record('L01', roleCalls.some((input: any) => typeof input.subagent_type === 'string' && input.subagent_type), 'Child role appears in Agent assignment');
  const childModels = targets.flatMap(target => transcripts[children.indexOf(target)] ?? []).filter(m => m.type === 'assistant').map((m: any) => m.message?.model).filter((m: any) => typeof m === 'string');
  record('L02', childModels.length > 0, 'Resolved model appears in child transcript');
  record('L03', roleCalls.some((input: any) => typeof input.prompt === 'string' && labels.some(label => input.prompt.includes(label + '.txt'))), 'Assigned child instructions identify its file');
  record('L07', targets.some(target => (transcripts[children.indexOf(target)] ?? []).some((m: any) =>
    Array.isArray(m.message?.content) && m.message.content.some((b: any) => b.type === 'tool_use' && b.name === 'Read'))), 'Child transcript includes a file read');
  const relayed = found && codes.every(code => (parent.turns ?? [parent.text]).some(text => text.includes('DECIDE ' + code)));
  record(parallel ? 'F17' : 'F16', relayed, 'Parent relayed each verified child decision');
  await client.close();
  const next = await other();
  await next.resume(id, cwd);
  const independent = await Promise.all(targets.filter(Boolean).map(child => getSubagentMessages(id, child, { dir: cwd })));
  record('F11', found && independent.every((ms, i) => repliesFromMessages(ms).includes('DECIDE ' + codes[i])), 'Independent client can read saved child proposal transcript');
  if (!relayed) return;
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
