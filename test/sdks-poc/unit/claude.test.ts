import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  execFileSync: vi.fn(), query: vi.fn(), getSessionMessages: vi.fn(),
  queryCalls: [] as Array<{ prompt: unknown; options: Record<string, unknown> }>,
}));

vi.mock('node:child_process', () => ({ execFileSync: mocks.execFileSync }));
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: mocks.query,
  getSessionMessages: mocks.getSessionMessages,
}));

import { createClaude } from '../providers/claude.js';

describe('Claude subscription provider', () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  beforeEach(() => {
    for (const key of Object.keys(process.env)) {
      if (/^(ANTHROPIC_|CLAUDE_CODE_)/.test(key)) vi.stubEnv(key, undefined);
    }
    mocks.queryCalls.length = 0;
    mocks.query.mockImplementation((arg: { prompt: unknown; options: Record<string, unknown> }) => {
      mocks.queryCalls.push(arg);
      return {
        supportedAgents: async () => [],
        supportedModels: async () => [{ value: 'claude-test', displayName: 'Test' }],
        supportedCommands: async () => [{ name: 'review' }],
        close: vi.fn(),
        async *[Symbol.asyncIterator]() {
          yield { type: 'result', subtype: 'success', session_id: arg.options.sessionId ?? arg.options.resume, result: 'answer' };
        },
      };
    });
    mocks.getSessionMessages.mockResolvedValue([{ message: { content: [{ type: 'text', text: 'prior answer' }] } }]);
    mocks.execFileSync.mockImplementation((exe: string, args: string[]) => {
      if (exe === 'which' || exe === 'where') return '/bin/claude';
      if (args[0] === '--version') return '2.1.0';
      if (args[0] === 'auth') return JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'pro', claudeCodeVersion: '2.1.0' });
      throw new Error(`unexpected command ${exe} ${args.join(' ')}`);
    });
  });

  it('rejects alternate routing before any SDK request', async () => {
    vi.stubEnv('ANTHROPIC_BASE_URL', 'https://example.invalid');
    await expect(createClaude(vi.fn()).connect()).rejects.toThrow(/subscription/i);
    expect(mocks.queryCalls).toHaveLength(0);
  });

  it('rejects unauthenticated and API-key accounts', async () => {
    const provider = createClaude(vi.fn());
    mocks.execFileSync.mockImplementation((_exe: string, args: string[]) => args[0] === 'which' ? '/bin/claude' : JSON.stringify({ loggedIn: false, authMethod: 'none' }));
    await expect(provider.connect()).rejects.toThrow(/subscription/i);
    mocks.execFileSync.mockImplementation((_exe: string, args: string[]) => args[0] === 'which' ? '/bin/claude' : JSON.stringify({ loggedIn: true, authMethod: 'api_key', subscriptionType: 'pro' }));
    await expect(provider.connect()).rejects.toThrow(/subscription/i);
  });

  it('selects the executable npm entry on Windows', async () => {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
    Object.defineProperty(process, 'platform', { value: 'win32' });
    try {
      const started: string[] = [];
      mocks.execFileSync.mockImplementation((exe: string, args: string[]) => {
        if (exe === 'where') return 'C:\\npm\\claude\r\nC:\\npm\\claude.cmd\r\nC:\\npm\\bin\\claude.exe';
        started.push(exe);
        return args[0] === '--version' ? '2.1.0' : JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'pro' });
      });
      await createClaude(vi.fn()).connect();
      expect(started).toEqual(['C:\\npm\\bin\\claude.exe', 'C:\\npm\\bin\\claude.exe']);
    } finally { Object.defineProperty(process, 'platform', platform); }
  });

  it('keeps reading parent turns until background subagents have reported', async () => {
    mocks.query.mockImplementation((arg: { options: Record<string, unknown> }) => {
      const session_id = arg.options.sessionId;
      const result = (text: string) => ({ type: 'result', subtype: 'success', session_id, result: text });
      return {
        close: vi.fn(),
        async *[Symbol.asyncIterator]() {
          yield { type: 'system', subtype: 'task_started', task_id: 'alpha' };
          yield result('started');
          yield { type: 'system', subtype: 'task_notification', task_id: 'alpha', status: 'completed' };
          yield result('DECIDE alpha');
        },
      };
    });
    const provider = createClaude(vi.fn());
    await provider.connect();
    const id = await provider.start(process.cwd());
    expect(await provider.run(id, 'delegate')).toEqual({ id, text: 'DECIDE alpha', turns: ['started', 'DECIDE alpha'] });
  });

  it('discovers models and skills, sends twice with resume, reads history and closes', async () => {
    const emit = vi.fn();
    const provider = createClaude(emit);
    await expect(provider.connect()).resolves.toMatchObject({ auth: 'claude-subscription', version: '2.1.0' });
    expect(await provider.models()).toEqual(['claude-test']);
    expect(await provider.skills('/repo')).toEqual(['review']);
    const id = await provider.start('/repo');
    await expect(provider.send(id, 'one')).resolves.toEqual({ id, text: 'answer' });
    await expect(provider.send(id, 'two')).resolves.toEqual({ id, text: 'answer' });
    expect(mocks.queryCalls.filter(c => c.prompt === 'one' || c.prompt === 'two')).toHaveLength(2);
    expect(mocks.queryCalls.find(c => c.prompt === 'two')?.options).toMatchObject({ resume: id, pathToClaudeCodeExecutable: '/bin/claude' });
    await expect(provider.history(id)).resolves.toEqual(['prior answer']);
    await provider.close();
    expect(emit).toHaveBeenCalledWith('in', 'result', expect.any(Object));
  });

  it('uses streaming input for callbacks, keeps the CLI pinned and relays structured output', async () => {
    const emit = vi.fn();
    const provider = createClaude(emit);
    await provider.connect();
    const id = await provider.start('/fixture');
    mocks.query.mockImplementationOnce(({ prompt, options }) => ({
      close: vi.fn(),
      async *[Symbol.asyncIterator]() {
        expect(options.permissionMode).toBe('default');
        expect(options.strictMcpConfig).toBe(true);
        expect(options.pathToClaudeCodeExecutable).toBe('/bin/claude');
        const input = await prompt.next();
        expect(input.value.message.content).toBe('ask');
        await options.canUseTool('Write', {}, {});
        yield { type:'result', subtype:'success', session_id:id, result:'', structured_output:{answer:1} };
      },
    }));
    const reply = await provider.run(id, 'ask', { canUseTool: async () => ({ behavior:'deny', message:'fixture' }) });
    expect(JSON.parse(reply.text)).toEqual({ answer: 1 });
    expect(emit).toHaveBeenCalledWith('out', 'permission/deny', {});
    await provider.close();
  });
});
