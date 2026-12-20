import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
import { createInterface } from 'node:readline';
import { expect, it, vi } from 'vitest';
import { Codex } from './codex.js';
import type { Settings } from '../domain/session.js';
import type { AgentEvent } from '../ports/agent.js';

function createAppServer(
  onTurn: (options: unknown) => void = () => {},
  configuredModel = 'custom',
  configuredEffort?: string,
  review?: {
    onThread: (method: string, params: unknown) => void;
    effective: (requested?: string) => string | undefined;
    resolved?: boolean;
  },
  confirmProfile = false,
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
    if (confirmProfile && params?.permissions && method.startsWith('thread/')) {
      return send({
        id,
        result: {
          thread: { id: 'a' },
          cwd: params.cwd,
          approvalsReviewer: params.approvalsReviewer,
          activePermissionProfile: { id: params.permissions },
        },
      });
    }
    if (method === 'thread/unsubscribe') {
      review?.onThread(method, params);
      return send({ id, result: { status: 'unsubscribed' } });
    }
    if (method === 'thread/start' || method === 'thread/resume') {
      review?.onThread(method, params);
      const approvalsReviewer = review?.effective(params.approvalsReviewer);
      return send({ id, result: { thread: { id: params.threadId ?? 'a' }, approvalsReviewer } });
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
      if (review?.resolved) {
        return send({
          method: 'turn/completed',
          params: { threadId, turn: { status: 'completed' } },
        });
      }
      if (confirmProfile)
        return send({
          id: threadId,
          method: 'item/permissions/requestApproval',
          params: { threadId, permissions: { fileSystem: { read: ['/outside'] } } },
        });
      return send({
        id: threadId,
        method: 'item/commandExecution/requestApproval',
        params: { threadId, command: 'test' },
      });
    }
    if (result) {
      if (confirmProfile) {
        onTurn(result);
        return send({
          method: 'turn/completed',
          params: { threadId: id, turn: { status: 'completed' } },
        });
      }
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

function reviewerFixture(effective = (requested?: string) => requested, resolved = true) {
  const onThread = vi.fn();
  const onTurn = vi.fn();
  const approve = vi.fn(async () => true);
  const agent = new Codex('test', () =>
    createAppServer(onTurn, 'custom', undefined, { onThread, effective, resolved }),
  );

  async function run(settings: Settings, sessionId?: string) {
    const events = agent.run({
      id: 'a',
      root: '/repo',
      prompt: 'test',
      sessionId,
      settings,
      signal: new AbortController().signal,
      approve,
    });

    for await (const event of events) expect(event.type).toBeTruthy();
  }

  return { agent, onThread, onTurn, approve, run };
}

const manual = { model: '', permission: 'workspace-write' } as const;

const automatic = { ...manual, approvalsReviewer: 'auto_review' } as const;

it('switches reviewers on resume and keeps workspace restrictions on each turn', async () => {
  const { agent, onThread, onTurn, approve, run } = reviewerFixture();

  try {
    await run(automatic);
    await run(manual, 'a');
    await run(automatic, 'a');

    for (const [index, reviewer] of ['auto_review', 'user', 'auto_review'].entries()) {
      const review = { approvalPolicy: 'on-request', approvalsReviewer: reviewer };
      expect(onThread.mock.calls[index]).toEqual([
        index === 0 ? 'thread/start' : 'thread/resume',
        expect.objectContaining({ ...review, sandbox: 'workspace-write' }),
      ]);
      expect(onTurn.mock.calls[index][0]).toMatchObject({
        ...review,
        sandboxPolicy: { type: 'workspaceWrite', writableRoots: ['/repo'], networkAccess: false },
      });
    }
    expect(approve).not.toHaveBeenCalled();
  } finally {
    agent.dispose();
  }
});

it('forwards requests that Codex still sends during automatic review', async () => {
  const { agent, approve, run } = reviewerFixture(undefined, false);

  try {
    await run(automatic);

    expect(approve).toHaveBeenCalledWith('Run command?', expect.stringContaining('test'));
  } finally {
    agent.dispose();
  }
});

it.each([undefined, 'user'])(
  'stops before sending a prompt if automatic review resolves to %s',
  async (effective) => {
    const { agent, onTurn, run } = reviewerFixture(() => effective);

    try {
      await expect(run(automatic)).rejects.toThrow('did not confirm automatic');
      expect(onTurn).not.toHaveBeenCalled();
    } finally {
      agent.dispose();
    }
  },
);

it('keeps Default inherited and read-only non-interactive', async () => {
  const { agent, onThread, onTurn, run } = reviewerFixture();

  try {
    await run({ model: '', permission: 'default' }, 'a');
    await run({ model: '', permission: 'read-only' }, 'a');

    expect(onThread.mock.calls[0][1]).toEqual({ cwd: '/repo', threadId: 'a' });
    expect(onTurn.mock.calls[0][0]).toEqual({ threadId: 'a', input: expect.any(Array) });
    expect(onTurn.mock.calls[1][0]).toMatchObject({
      approvalPolicy: 'never',
      sandboxPolicy: { type: 'readOnly' },
    });
    expect(onTurn.mock.calls[1][0]).not.toHaveProperty('approvalsReviewer');
  } finally {
    agent.dispose();
  }
});

it('reopens a loaded session when resume returns the previous reviewer', async () => {
  const effective = vi.fn().mockReturnValueOnce('auto_review').mockReturnValue('user');
  const { agent, run, onThread, onTurn } = reviewerFixture(effective);

  try {
    await run(manual, 'a');

    expect(onThread.mock.calls.map(([method]) => method)).toEqual([
      'thread/resume',
      'thread/unsubscribe',
      'thread/resume',
    ]);
    expect(onThread.mock.calls[1][1]).toEqual({ threadId: 'a' });
    expect(onTurn).toHaveBeenCalledTimes(1);
    expect(onTurn.mock.calls[0][0].approvalsReviewer).toBe('user');
  } finally {
    agent.dispose();
  }
});

it('does not send a prompt when reopening still returns the wrong reviewer', async () => {
  const { agent, run, onTurn } = reviewerFixture(() => 'auto_review');

  try {
    await expect(run(manual, 'a')).rejects.toThrow('did not confirm manual');
    expect(onTurn).not.toHaveBeenCalled();
  } finally {
    agent.dispose();
  }
});

it('never unsubscribes an active conversation when another run requests a different reviewer', async () => {
  const onThread = vi.fn();
  const agent = new Codex('test', () =>
    createAppServer(undefined, 'custom', undefined, {
      onThread,
      effective: () => 'user',
      resolved: true,
    }),
  );
  const request = {
    id: 'a',
    root: '/repo',
    prompt: 'test',
    sessionId: 'a',
    settings: manual,
    signal: new AbortController().signal,
    approve: async () => true,
  };
  const first = agent.run(request)[Symbol.asyncIterator]();

  try {
    await first.next();
    await first.next();
    const second = agent.run({ ...request, settings: automatic })[Symbol.asyncIterator]();

    await expect(second.next()).rejects.toThrow('already running');
    expect(onThread.mock.calls.some(([method]) => method === 'thread/unsubscribe')).toBe(false);
  } finally {
    await first.return?.(undefined);
    agent.dispose();
  }
});

it.each([true, false])('limits additional Codex access to one turn (allow=%s)', async (allow) => {
  const messages = vi.fn();
  const agent = new Codex('test', () =>
    createAppServer(messages, 'custom', undefined, undefined, true),
  );
  const approve = vi.fn(async () => allow);

  try {
    for (const sessionId of [undefined, 'a']) {
      const stream = agent.run({
        id: 'a',
        root: '/task',
        repositoryFree: true,
        sessionId,
        prompt: 'hello',
        settings: { model: '', permission: 'default' },
        signal: new AbortController().signal,
        approve,
      });
      for await (const event of stream) expect(event.type).toBeTruthy();
    }

    expect(approve).toHaveBeenCalledTimes(2);
    expect(messages).toHaveBeenLastCalledWith({
      permissions: allow ? { fileSystem: { read: ['/outside'] } } : {},
      scope: 'turn',
    });
  } finally {
    agent.dispose();
  }
});

it('never sends a prompt when Codex cannot confirm the permission profile', async () => {
  const turn = vi.fn();
  const agent = new Codex('test', () => createAppServer(turn));
  try {
    const stream = agent.run({
      id: 'a',
      root: '/task',
      repositoryFree: true,
      prompt: 'hello',
      settings: { model: '', permission: 'default' },
      signal: new AbortController().signal,
      approve: async () => false,
    });

    await expect(stream[Symbol.asyncIterator]().next()).rejects.toThrow('did not confirm');
    expect(turn).not.toHaveBeenCalled();
  } finally {
    agent.dispose();
  }
});
