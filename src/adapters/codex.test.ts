import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
import { createInterface } from 'node:readline';
import { expect, it, vi } from 'vitest';
import { Codex } from './codex.js';
import type { AgentEvent } from '../ports/agent.js';
function server() {
  const stdin = new PassThrough(),
    stdout = new PassThrough();
  const send = (value: unknown) => stdout.write(JSON.stringify(value) + '\n');
  createInterface({ input: stdin }).on('line', (line) => {
    const { id, method, params, result } = JSON.parse(line);
    if (method === 'initialized') return;
    if (method === 'account/read') return send({ id, result: { account: { type: 'chatgpt' } } });
    if (method === 'thread/resume') {
      if (params.sandbox || params.model || params.approvalPolicy)
        return send({ id, error: { message: 'Unexpected override' } });
      return send({ id, result: { thread: { id: params.threadId } } });
    }
    if (method === 'turn/start') {
      const threadId = params.threadId;
      send({ id, result: { turn: { id: 't' } } });
      send({ method: 'item/agentMessage/delta', params: { threadId, delta: threadId } });
      return send({
        id: threadId,
        method: 'item/commandExecution/requestApproval',
        params: { threadId, command: 'test' },
      });
    }
    if (result)
      return send({
        method: 'turn/completed',
        params: {
          threadId: id,
          turn: {
            status:
              result.decision === (id === 'a' ? 'accept' : 'decline') ? 'completed' : 'failed',
          },
        },
      });
    send({ id, result: {} });
  });
  return Object.assign(new EventEmitter(), {
    stdin,
    stdout,
    stderr: new PassThrough(),
    kill: () => stdin.end(),
  }) as unknown as ChildProcessWithoutNullStreams;
}
it('routes concurrent deltas and approval responses by resumed thread', async () => {
  const launch = vi.fn(server);
  const agent = new Codex('test', launch);
  async function run(id: string) {
    const events: AgentEvent[] = [];
    for await (const e of agent.run({
      id,
      sessionId: id,
      root: '.',
      prompt: 'test',
      signal: new AbortController().signal,
      settings: { model: '', permission: 'default' },
      approve: async () => id === 'a',
    }))
      events.push(e);
    return events;
  }
  try {
    const results = await Promise.all([run('a'), run('b')]);
    expect(launch).toHaveBeenCalledTimes(1);
    expect(results.map((r) => r.at(-1))).toEqual([
      { type: 'delta', text: 'a' },
      { type: 'delta', text: 'b' },
    ]);
  } finally {
    agent.dispose();
  }
});
