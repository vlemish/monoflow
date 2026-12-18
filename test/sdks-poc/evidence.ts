import { summarizeCodexUsage } from './usage.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EventSink } from './contract.js';

type Outcome = 'passed' | 'failed' | 'blocked' | 'inconclusive';
const outcomes: Outcome[] = ['passed', 'failed', 'blocked', 'inconclusive'];
const slug = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64) || 'scenario';
const title = (value: string) => value.replace(/[<>`*_#[\]{}|]/g, '').replace(/[\r\n]+/g, ' ').trim().slice(0, 100) || 'Scenario';
const num = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined;

export function createEvidence(baseDir: string, provider: 'codex' | 'claude') {
  const runDir = join(baseDir, `evidence-${provider}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  mkdirSync(runDir, { recursive: true });
  const rows: string[] = [];
  const scenarios: { id: string; title: string; outcome: Outcome; detail: string; start: number; end: number }[] = [];
  const aliases = new Map<string,string>();
  let finished = false;
  let version = 'unreported';
  const emit: EventSink = (direction, name, data) => {
    if (finished) throw new Error('Evidence run already finished');
    const o = data && typeof data === 'object' ? data as Record<string, unknown> : {};
    const event: Record<string, string | number> = {
      correlationId: `evt-${rows.length + 1}`,
      direction,
      name: /^[a-zA-Z0-9_./:-]{1,80}$/.test(name) ? name : 'other',
    };
    for (const key of ['threadId', 'turnId', 'session_id', 'parent_tool_use_id', 'task_id', 'parent_task_id', 'tool_use_id', 'agent_id']) {
      const id = o[key];
      if (typeof id !== 'string' || !id) continue;
      if (!aliases.has(id)) aliases.set(id, 'id-' + (aliases.size + 1));
      event[key] = aliases.get(id)!;
    }
    if (provider === 'claude' && typeof o.subtype === 'string' && /^[a-z_]{1,64}$/.test(o.subtype)) {
      event.subtype = o.subtype;
    }
    const token = o.tokenUsage as {total?: Record<string, unknown>; modelContextWindow?: unknown};
    const input = num(token?.total?.inputTokens);
    const output = num(token?.total?.outputTokens);
    if (input !== undefined && output !== undefined) {
      event.cumulativeInput = input;
      event.cumulativeOutput = output;
    }
    const itemType = (o.item as {type?: unknown})?.type;
    if (typeof itemType === 'string' && /^[a-zA-Z]{1,50}$/.test(itemType)) event.itemType = itemType;
    const usage = (o.tokenUsage as {last?: unknown})?.last ?? o.usage ?? o;
    for (const key of ['inputTokens', 'outputTokens', 'cachedInputTokens', 'reasoningOutputTokens', 'totalTokens', 'input_tokens', 'output_tokens', 'total_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens']) {
      const value = num((usage as Record<string,unknown>)[key]);
      if (value !== undefined) event[key] = value;
    }
    rows.push(JSON.stringify(event));
  };
  const record = (id: string, outcome: Outcome, detail: string, shared = false) => {
    if (finished) throw new Error('Evidence run already finished');
    if (!outcomes.includes(outcome)) throw new Error('Invalid outcome');
    const start = shared ? 1 : (scenarios.at(-1)?.end ?? 0) + 1;
    scenarios.push({ id: slug(id), title: title(id), outcome, detail: title(detail), start, end: rows.length });
  };
  const setVersion = (value: string) => { if (!finished) version = value.match(/\d+\.\d+\.\d+/)?.[0] || 'unreported'; };
  const finish = () => {
    if (!finished) {
      finished = true;
      writeFileSync(join(runDir, 'communication.jsonl'), rows.length ? rows.join('\n') + '\n' : '', 'utf8');
      const totals = provider === 'codex' ? summarizeCodexUsage(rows.map(line => JSON.parse(line))) : undefined;
      const usage = totals?.turns ? totals : undefined;
      const counters = new Map<string, { input: number; output: number }>();
      for (const line of rows) {
        const e = JSON.parse(line);
        if (e.threadId && e.cumulativeInput !== undefined) {
          counters.set(e.threadId, { input: e.cumulativeInput, output: e.cumulativeOutput });
        }
      }
      const threadTotals = Object.fromEntries(counters);
      writeFileSync(join(runDir, 'summary.json'), JSON.stringify({ provider, version, lastSamples: usage, threadTotals, scenarios }, null, 2) + '\n', 'utf8');
      const lines = ['# Capabilities', '', `Provider: ${provider} (${version})`, '', ...scenarios.map(s => {
        const status = s.outcome === 'passed' ? 'available' : 'unverified';
        const refs = s.end >= s.start && rows.length ? `communication.jsonl lines ${s.start}–${s.end}` : 'no communication events';
        return `- **${s.title}**: ${status} (${s.outcome}) — ${s.detail} ([${refs}](communication.jsonl))`;
      }), ''];
      for (const [id, count] of counters) {
        lines.push(id + ' cumulative counters: ' + count.input + ' input, ' + count.output + ' output.', '');
      }
      writeFileSync(join(runDir, 'capabilities.md'), lines.join('\n'), 'utf8');
    }
    return runDir;
  };
  return { emit, record, setVersion, finish };
}
