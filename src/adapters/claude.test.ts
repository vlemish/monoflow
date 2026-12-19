import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Claude } from './claude.js';
import type { Run } from '../ports/agent.js';

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query: mocks.query }));

function stream(messages: unknown[] = []) {
  let interrupt!: () => void;
  const interrupted = new Promise<void>((resolve) => {
    interrupt = resolve;
  });
  const query = {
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
    const q = stream([done]);
    const run = request();
    await collect(new Claude('claude').run(run));
    const opts = mocks.query.mock.calls[0][0].options;
    expect(opts.permissionMode).toBeUndefined();
    expect(opts.settingSources).toEqual(['user', 'project', 'local']);
    expect(await opts.canUseTool('Bash', { command: 'pwd' }, {})).toEqual({
      behavior: 'allow',
      updatedInput: { command: 'pwd' },
    });
    expect(run.approve).toHaveBeenCalledWith('Bash', '{"command":"pwd"}');
    expect(q.close).toHaveBeenCalled();
  });

  it('denies writes in read-only mode', async () => {
    stream([done]);
    const run = request({ settings: { model: '', permission: 'read-only' } });
    await collect(new Claude('claude').run(run));
    const opts = mocks.query.mock.calls[0][0].options;
    expect(opts.permissionMode).toBe('plan');
    expect(opts.tools).toContain('Read');
    expect(await opts.canUseTool('Write', { file_path: '/workspace/a' }, {})).toMatchObject({
      behavior: 'deny',
    });
    expect(run.approve).not.toHaveBeenCalled();
  });

  it('resumes with the saved session and keeps requested model and write approval mode', async () => {
    stream([done]);
    const run = request({
      sessionId: 'saved',
      settings: { model: 'sonnet', permission: 'workspace-write' },
    });
    await collect(new Claude('claude').run(run));
    const call = mocks.query.mock.calls[0][0];
    expect(call.options.resume).toBe('saved');
    expect(call.options.sessionId).toBeUndefined();
    expect(call.options.model).toBe('sonnet');
    expect(call.options.permissionMode).toBe('acceptEdits');
    expect(await call.options.canUseTool('Edit', { file_path: 'x' }, {})).toMatchObject({
      behavior: 'allow',
    });
    expect(run.approve).toHaveBeenCalledOnce();
  });

  it('interrupts the active stream when aborted', async () => {
    const q = stream();
    const controller = new AbortController();
    const run = request({ signal: controller.signal });
    const consume = collect(new Claude('claude').run(run));
    await vi.waitFor(() => expect(mocks.query).toHaveBeenCalledOnce());
    controller.abort();
    await consume;
    expect(q.interrupt).toHaveBeenCalledOnce();
    expect(q.close).toHaveBeenCalledOnce();
  });
});
async function collect(source: AsyncIterable<unknown>) {
  const values = [];
  for await (const value of source) values.push(value);
  return values;
}
