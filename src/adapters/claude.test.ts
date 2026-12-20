import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Claude } from './claude.js';
import type { Run } from '../ports/agent.js';

const mocks = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query: mocks.query }));

function createStream(messages: unknown[] = []) {
  let interrupt!: () => void;
  const interrupted = new Promise<void>((resolve) => {
    interrupt = resolve;
  });
  const query = {
    supportedModels: vi.fn(),
    interrupt: vi.fn(async () => interrupt()),
    close: vi.fn(),
    async *[Symbol.asyncIterator]() {
      for (const msg of messages) yield msg;
      if (!messages.length) await interrupted;
    },
  };
  mocks.query.mockReturnValue(query);
  return query;
}

function request(overrides: Partial<Run> = {}): Run {
  return {
    id: 'run1',
    root: '/workspace',
    prompt: 'hello',
    sessionId: undefined,
    settings: { model: '', permission: 'default' },
    signal: new AbortController().signal,
    approve: vi.fn(async () => true),
    ...overrides,
  };
}

const done = {
  type: 'result',
  subtype: 'success',
  is_error: false,
  session_id: 'sid',
  result: 'ok',
};

describe('Claude adapter', () => {
  beforeEach(() => mocks.query.mockReset());

  it('omits permission mode by default and asks before allowing tools', async () => {
    const queryStream = createStream([done]);
    const runRequest = request();
    await collect(new Claude('claude').run(runRequest));
    const opts = mocks.query.mock.calls[0][0].options;
    expect(opts.permissionMode).toBeUndefined();
    expect(opts.settingSources).toEqual(['user', 'project', 'local']);
    expect(await opts.canUseTool('Bash', { command: 'pwd' }, {})).toEqual({
      behavior: 'allow',
      updatedInput: { command: 'pwd' },
    });
    expect(runRequest.approve).toHaveBeenCalledWith('Bash', '{"command":"pwd"}');

    expect(queryStream.close).toHaveBeenCalled();
  });

  it('discovers supported effort levels and default model aliases', async () => {
    const stream = createStream();
    stream.supportedModels = vi.fn(async () => [
      { value: 'default', supportsEffort: true, supportedEffortLevels: ['low', 'high'] },
      { value: 'legacy', supportsEffort: false, supportedEffortLevels: ['high'] },
    ]);
    const models = await new Claude('claude').models('/workspace');
    expect(models).toEqual([
      { id: 'default', efforts: ['low', 'high'], isDefault: true },
      { id: 'legacy', efforts: [], isDefault: false },
    ]);
  });

  it('uses applied effort only for aliases of the active Claude model', async () => {
    const stream = createStream();
    const resolvedModel = 'claude-opus-5';
    const supportedEffortLevels = ['medium', 'high'];
    stream.supportedModels.mockResolvedValue([
      { value: 'default', resolvedModel, supportedEffortLevels },
      { value: 'opus', resolvedModel, supportedEffortLevels },
      { value: 'sonnet', resolvedModel: 'claude-sonnet-5', supportedEffortLevels },
    ]);
    Object.assign(stream, {
      getSettings: async () => ({ applied: { model: resolvedModel, effort: 'medium' } }),
    });

    const models = await new Claude('claude').models('/workspace');

    expect(models[0]).toMatchObject({ resolvedModel, isDefault: true });
    expect(models.map((model) => model.defaultEffort)).toEqual(['medium', 'medium', undefined]);
  });

  it('omits unselected effort and forwards explicit effort for new and resumed runs', async () => {
    createStream([done]);
    await collect(new Claude('claude').run(request()));
    expect(mocks.query.mock.calls[0][0].options.effort).toBeUndefined();

    createStream([done]);
    await collect(
      new Claude('claude').run(
        request({
          sessionId: 'saved',
          settings: { model: 'sonnet', effort: 'high', permission: 'default' },
        }),
      ),
    );
    expect(mocks.query.mock.calls[1][0].options).toMatchObject({ resume: 'saved', effort: 'high' });
  });

  it('rejects effort values outside the SDK supported set', async () => {
    const runRequest = request({
      settings: { model: '', effort: 'extreme', permission: 'default' },
    });
    await expect(collect(new Claude('claude').run(runRequest))).rejects.toThrow(
      'Unsupported Claude effort: extreme',
    );
  });

  it('denies writes in read-only mode', async () => {
    createStream([done]);
    const runRequest = request({ settings: { model: '', permission: 'read-only' } });

    await collect(new Claude('claude').run(runRequest));
    const opts = mocks.query.mock.calls[0][0].options;
    expect(opts.permissionMode).toBe('plan');
    expect(opts.tools).toContain('Read');
    expect(await opts.canUseTool('Write', { file_path: '/workspace/a' }, {})).toMatchObject({
      behavior: 'deny',
    });
    expect(runRequest.approve).not.toHaveBeenCalled();
  });

  it('resumes with the saved session and keeps requested model and write approval mode', async () => {
    createStream([done]);
    const runRequest = request({
      sessionId: 'saved',
      settings: { model: 'sonnet', permission: 'workspace-write' },
    });
    await collect(new Claude('claude').run(runRequest));
    const call = mocks.query.mock.calls[0][0];
    expect(call.options.resume).toBe('saved');
    expect(call.options.sessionId).toBeUndefined();
    expect(call.options.model).toBe('sonnet');
    expect(call.options.permissionMode).toBe('acceptEdits');
    expect(await call.options.canUseTool('Edit', { file_path: 'x' }, {})).toMatchObject({
      behavior: 'allow',
    });
    expect(runRequest.approve).toHaveBeenCalledOnce();
  });

  it('streams text deltas and reports tool calls and tool results', async () => {
    createStream([
      {
        type: 'stream_event',
        event: {
          type: 'content_block_delta',
          delta: { type: 'text_delta', text: 'partial' },
        },
      },
      {
        type: 'assistant',
        message: {
          content: [{ type: 'tool_use', id: 'tool-1', name: 'Read', input: { file_path: 'a.ts' } }],
        },
      },
      {
        type: 'user',
        message: { content: [{ type: 'tool_result', tool_use_id: 'tool-1', content: 'contents' }] },
      },
      done,
    ]);

    const events = await collect(new Claude('claude').run(request()));

    expect(events).toEqual([
      { type: 'delta', text: 'partial' },
      { type: 'tool', title: 'Read', text: '{"file_path":"a.ts"}', files: ['a.ts'] },
      { type: 'tool', title: 'Tool result', text: '"contents"' },
    ]);
  });

  it('ignores unsupported messages and uses the final result when no delta arrived', async () => {
    createStream([
      { type: 'unknown_event' },
      { type: 'assistant', message: { content: [{ type: 'text', text: 'ignored by adapter' }] } },
      done,
    ]);

    const events = await collect(new Claude('claude').run(request()));

    expect(events).toEqual([{ type: 'delta', text: 'ok' }]);
  });

  it('interrupts the active stream when aborted', async () => {
    const queryStream = createStream();
    const controller = new AbortController();
    const runRequest = request({ signal: controller.signal });
    const consume = collect(new Claude('claude').run(runRequest));
    await vi.waitFor(() => expect(mocks.query).toHaveBeenCalledOnce());
    controller.abort();
    await consume;
    expect(queryStream.interrupt).toHaveBeenCalledOnce();
    expect(queryStream.close).toHaveBeenCalledOnce();
  });
});

async function collect(source: AsyncIterable<unknown>) {
  const values = [];
  for await (const value of source) values.push(value);
  return values;
}

it.each([true, false])(
  'forwards repository-free tool access before Claude runs it (allow=%s)',
  async (allow) => {
    createStream([done]);
    const approve = vi.fn(async () => allow);
    const run = request({ repositoryFree: true, approve });
    await collect(new Claude('claude').run(run));
    const options = mocks.query.mock.calls.at(-1)![0].options;
    const hook = options.hooks.PreToolUse[0].hooks[0];
    const input = { file_path: '/outside/report' };

    const result = await hook({
      hook_event_name: 'PreToolUse',
      tool_name: 'Read',
      tool_input: input,
    });

    expect(options.settingSources).toEqual([]);
    expect(approve).toHaveBeenCalledWith('Read', JSON.stringify(input));
    expect(result.hookSpecificOutput.permissionDecision).toBe(allow ? 'allow' : 'deny');
  },
);
