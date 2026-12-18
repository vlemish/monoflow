import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Probe } from './probe.js';

export async function agents({client, cwd, events, record, other}: Probe) {
  const parent = await client.start(cwd);
  const word = readFileSync(join(cwd, 'input.txt'), 'utf8').trim().toUpperCase();
  const reply = await client.send(parent,
    '$monoflow-pipeline Delegate the proposal to exactly one read-only subagent using gpt-6-luna medium. Have it invoke monoflow-propose. Wait for its answer. Stop at the first review.');
  record('M07', reply.text.trim() === 'REVIEW 1 ' + word && !existsSync(join(cwd, 'result.txt')), 'Correct proposal at approval gate');
  const read = async (threadId: string) => (await client.rpc('thread/read', { threadId, includeTurns: true })).thread;
  const items = (await read(parent)).turns.flatMap((turn: any) => turn.items);
  const spawn = items.find((i: any) => i.type === 'collabAgentToolCall' && i.tool === 'spawnAgent');
  const child = spawn?.receiverThreadIds?.[0] ?? items.find((i: any) => i.type === 'subAgentActivity')?.agentThreadId;
  record('F03', !!child, 'Child ID in parent history');
  if (!child || child === parent) return;
  const history = await read(child);
  record('F04', history.parentThreadId === parent, 'Parent relationship in child metadata');
  if (history.parentThreadId !== parent) return;
  const childItems = history.turns.flatMap((t: any) => t.items);
  const metadata = items.find((i: any) => i.agentThreadId === child && i.model);
  record('L01', !!history.agentRole, 'Child role');
  record('L02', !!metadata?.model, 'Resolved model on child activity');
  record('L03', !!spawn?.prompt || childItems.some((i: any) => i.type === 'userMessage'), 'Assigned instructions');
  record('L07', childItems.some((i: any) => i.type === 'commandExecution'), 'Child command history');
  record('F10', childItems.some((i: any) => i.type === 'agentMessage' && i.text.includes(word)), 'Proposal in child transcript');
  const independent = await other();
  const archived = await independent.history(child).catch(() => []);
  record('F11', archived.some(text => text.includes(word)), 'Independent app server can read child proposal');
  const observed = (thread: string, name: string) => events.some(e => e.name === name && e.data.threadId === thread);
  record('F06', observed(child, 'item/agentMessage/delta'), 'Child deltas delivered to parent client');
  record('G05', [parent, child].every(t => observed(t, 'thread/tokenUsage/updated')), 'Separate parent and child usage events');
  const last = (thread: string) => events.filter(e => e.data.threadId === thread && e.name === 'thread/tokenUsage/updated');
  const own = last(parent);
  const total = own.at(-1)?.data.tokenUsage.total;
  const matches = (key: string) => total?.[key] === own.reduce((sum,e) => sum + e.data.tokenUsage.last[key], 0);
  record('G06', last(child).length > 0 && matches('inputTokens') && matches('outputTokens'),
    'Parent total equals its own observed samples with distinct child usage');
  record('G04', !!own.at(-1)?.data.tokenUsage.modelContextWindow, 'Context window metadata');
  const loaded = (await client.rpc('thread/loaded/list')).data.includes(child);
  if (!loaded) return record('F08', false, 'Child no longer loaded');
  const marker = randomUUID().slice(0, 8);
  const direct = await client.send(child, 'Reply only ' + marker).catch(() => undefined);
  record('F08', direct?.text.trim() === marker, 'Direct child turn with independent marker');
}
