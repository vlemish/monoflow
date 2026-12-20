import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
import { createInterface } from 'node:readline';
import { expect, it, vi } from 'vitest';
import { Codex } from './codex.js';
import type { AgentEvent } from '../ports/agent.js';

function createAppServer(
  onTurn: (options: unknown) => void = () => {},
  configuredModel = 'custom',
  configuredEffort?: string,
) {
  const stdin = new PassThrough(),
    stdout = new PassThrough();
  const send = (value: unknown) => stdout.write(JSON.stringify(value) + '\n');
  createInterface({ input: stdin }).on('line', (line) => {
    const { id, method, params, result } = JSON.parse(line);
    if (method === 'initialized') return;
    if (method === 'account/read') return send({ id, result: { account: { type: 'chatgpt' } } });
    if (method === 'config/read') {
      if (!configuredModel) return send({ id, error: { message: 'Unsupported' } });
      const config = { model: configuredModel, model_reasoning_effort: configuredEffort };
      return send({ id, result: { config } });
    }
    if (method === 'model/list') {
      const data = [
        { id: 'other', isDefault: true },
        {
          id: 'custom',
          supportedReasoningEfforts: [{ reasoningEffort: 'medium' }, { reasoningEffort: 'high' }],
          defaultReasoningEffort: 'high',
        },
      ];
      return send({ id, result: { data } });
    }
    if (method === 'thread/start') return send({ id, result: { thread: { id: 'a' } } });
    if (method === 'thread/resume') {
      if (params.sandbox || params.model || params.approvalPolicy)
        return send({ id, error: { message: 'Unexpected override' } });
      return send({ id, result: { thread: { id: params.threadId } } });
    }
    if (method === 'turn/start') {
      onTurn(params);
      const threadId = params.threadId;
      send({ id, result: { turn: { id: 't' } } });
      send({ method: 'item/agentMessage/delta', params: { threadId, delta: threadId } });
      send({ method: 'unknown/event', params: { threadId } });
      send({
        method: 'item/started',
        params: { threadId, item: { type: 'fileChange', changes: [{ path: 'changed.txt' }] } },
      });
      send({
        method: 'item/completed',
        params: { threadId, item: { type: 'agentMessage', text: threadId } },
      });
      return send({
        id: threadId,
        method: 'item/commandExecution/requestApproval',
        params: { threadId, command: 'test' },
      });
    }
    if (result) {
      const expectedDecision = id === 'a' ? 'accept' : 'decline';
      return send({
        method: 'turn/completed',
        params: {
          threadId: id,
          turn: {
            status: result.decision === expectedDecision ? 'completed' : 'failed',
          },
        },
      });
    }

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
  const launchServer = vi.fn(createAppServer);
  const codexAgent = new Codex('test', launchServer);
  async function runConversation(id: string) {
    const events: AgentEvent[] = [];
    for await (const event of codexAgent.run({
      id,
      sessionId: id,
      root: '.',
      prompt: 'test',
      signal: new AbortController().signal,
      settings: { model: '', permission: 'default' },
      approve: async () => id === 'a',
    }))
      events.push(event);
    return events;
  }
  try {
    const results = await Promise.all([runConversation('a'), runConversation('b')]);

    expect(launchServer).toHaveBeenCalledTimes(1);
    expect(results.map((events) => events.filter((event) => event.type === 'delta'))).toEqual([
      [{ type: 'delta', text: 'a' }],
      [{ type: 'delta', text: 'b' }],
    ]);
    expect(results[0]).toContainEqual({
      type: 'tool',
      title: 'Started fileChange',
      text: JSON.stringify({ type: 'fileChange', changes: [{ path: 'changed.txt' }] }, null, 2),
      files: ['changed.txt'],
    });
  } finally {
    codexAgent.dispose();
  }
});

it('uses the configured model before the catalog default and preserves effort metadata', async () => {
  const agent = new Codex('test', () => createAppServer());
  const legacy = new Codex('test', () => createAppServer(undefined, ''));

  try {
    expect(await agent.models('/repo')).toEqual([
      { id: 'other', isDefault: false, efforts: [] },
      { id: 'custom', isDefault: true, efforts: ['medium', 'high'], defaultEffort: 'high' },
    ]);
    expect((await legacy.models('/repo')).filter((model) => model.isDefault)).toEqual([
      { id: 'other', isDefault: true, efforts: [] },
    ]);
  } finally {
    agent.dispose();
    legacy.dispose();
  }
});

it('prefers the configured effort on models that support it', async () => {
  const agent = new Codex('test', () => createAppServer(undefined, 'custom', 'medium'));

  try {
    const models = await agent.models('/repo');

    expect(models.map((model) => model.defaultEffort)).toEqual([undefined, 'medium']);
  } finally {
    agent.dispose();
  }
});

it('applies explicit effort on new and resumed turns and omits it for Default', async () => {
  const onTurn = vi.fn();
  const agent = new Codex('test', () => createAppServer(onTurn));

  try {
    for (const [sessionId, effort] of [
      [undefined, 'high'],
      ['a', 'medium'],
      ['a', undefined],
    ]) {
      const stream = agent.run({
        id: 'a',
        root: '/repo',
        prompt: 'test',
        sessionId,
        settings: { model: '', permission: 'default', effort },
        signal: new AbortController().signal,
        approve: async () => true,
      });
      for await (const event of stream) expect(event.type).toBeTruthy();
    }

    expect(onTurn.mock.calls[0][0].effort).toBe('high');
    expect(onTurn.mock.calls[1][0].effort).toBe('medium');
    expect(onTurn.mock.calls[2][0]).not.toHaveProperty('effort');
  } finally {
    agent.dispose();
  }
});
