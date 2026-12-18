import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { getSessionMessages, query, type Options, type Query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { EventSink, Provider, SessionReply } from '../contract.js';

export interface ClaudeClient extends Provider {
  run(id: string, prompt: string, settings?: Options): Promise<SessionReply>;
  quota(cwd: string): Promise<boolean>;
  inspect(cwd: string): Promise<{
    models: Awaited<ReturnType<Query['supportedModels']>>;
    commands: Awaited<ReturnType<Query['supportedCommands']>>;
    agents: Awaited<ReturnType<Query['supportedAgents']>>;
  }>;
}

export function createClaude(emit: EventSink): ClaudeClient {
  const sessions = new Map<string, { cwd: string; resume: boolean }>();
  const active = new Map<string, Query>();
  let cli: string | undefined;

  function options(cwd: string, settings: Options = {}): Options {
    if (!cli) throw new Error('Claude is disconnected');
    if (Object.keys(process.env).some(key =>
      /^(ANTHROPIC_(API_KEY|AUTH_TOKEN|BASE_URL|FOUNDRY_.+)|CLAUDE_CODE_(USE_.+|OAUTH_TOKEN|API_KEY_HELPER))$/.test(key) && process.env[key]
    )) throw new Error('Remove alternative Claude authentication or routing overrides');
    if (settings.permissionMode && !['default', 'dontAsk'].includes(settings.permissionMode)) {
      throw new Error('Unsupported probe permission mode');
    }
    const decide = settings.canUseTool;
    const canUseTool: Options['canUseTool'] = decide && (async (name, input, context) => {
      emit('in', 'permission/request', {});
      const decision = await decide(name, input, context);
      emit('out', 'permission/' + (decision?.behavior ?? 'unanswered'), {});
      return decision;
    });
    return {
      tools: ['Read', 'Skill'], maxTurns: 4, ...settings, canUseTool,
      strictMcpConfig: true, allowDangerouslySkipPermissions: false,
      cwd, pathToClaudeCodeExecutable: cli, settingSources: ['project'],
      permissionMode: settings.canUseTool ? 'default' : 'dontAsk', includePartialMessages: true,
    };
  }

  function session(id: string) {
    const state = sessions.get(id);
    if (!state) throw new Error('Unknown Claude session');
    return state;
  }

  async function discover<T>(cwd: string, read: (stream: Query) => Promise<T>) {
    let release!: () => void;
    const done = new Promise<void>(resolve => { release = resolve; });
    const stream = query({ prompt: (async function* () { await done; })(), options: options(cwd) });
    const timer = setTimeout(() => stream.close(), 30_000);
    try {
      emit('out', 'discovery', {});
      return await read(stream);
    } finally { clearTimeout(timer); release(); stream.close(); }
  }

  function inspect(cwd: string) {
    return discover(cwd, async stream => {
      const [models, commands, agents] = await Promise.all([
        stream.supportedModels(), stream.supportedCommands(), stream.supportedAgents(),
      ]);
      emit('in', 'discovery', {});
      return { models, commands, agents };
    });
  }

  return {
    async connect() {
      const run = (bin: string, args: string[]) =>
        execFileSync(bin, args, { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
      try {
        const found = run(process.platform === 'win32' ? 'where' : 'which', ['claude']).split(/\r?\n/);
        // On Windows, npm also installs an extensionless shim and a .cmd file that execFile cannot start.
        cli = process.platform === 'win32' ? found.find(path => /\.exe$/i.test(path)) ?? found[0] : found[0];
        options(process.cwd());
        const version = run(cli, ['--version']).split(' ')[0];
        emit('out', 'auth/status', {});
        const status = JSON.parse(run(cli, ['auth', 'status']));
        if (status.loggedIn !== true || status.authMethod !== 'claude.ai' ||
            !/^(pro|max|ultra|team|enterprise)$/i.test(status.subscriptionType) ||
            (status.apiProvider && status.apiProvider !== 'firstParty')) throw new Error();
        emit('in', 'auth/subscription', {});
        return { version, auth: 'claude-subscription' };
      } catch {
        cli = undefined;
        throw new Error('Installed Claude Code subscription login could not be verified');
      }
    },
    inspect,
    quota: cwd => discover(cwd, async stream => {
      const usage = await stream.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true });
      const limits = usage.rate_limits;
      return [limits?.five_hour, limits?.seven_day].some(w => typeof w?.utilization === 'number' &&
        w.utilization >= 0 && !!w.resets_at && Number.isFinite(Date.parse(w.resets_at)));
    }),
    models: async () => (await inspect(process.cwd())).models.map(m => m.value),
    skills: async cwd => (await inspect(cwd)).commands.map(c => c.name),
    async start(cwd) {
      options(cwd);
      const id = randomUUID();
      sessions.set(id, { cwd, resume: false });
      return id;
    },
    send(id, prompt) { return this.run(id, prompt); },
    async run(id, prompt, settings = {}) {
      const state = session(id);
      if (active.has(id)) throw new Error('Claude turn already active');
      const opts = options(state.cwd, settings);
      emit('out', state.resume ? 'session/resume' : 'session/start', { session_id: id });
      let release!: () => void;
      const done = new Promise<void>(resolve => { release = resolve; });
      async function* input(): AsyncGenerator<SDKUserMessage> {
        yield { type: 'user', session_id: id, parent_tool_use_id: null, message: { role: 'user', content: prompt } };
        await done;
      }
      const stream = query({ prompt: opts.canUseTool || opts.mcpServers ? input() : prompt, options: { ...opts, ...(state.resume ? { resume: id } : { sessionId: id }) } });
      active.set(id, stream);
      const timer = setTimeout(() => stream.close(), 120_000);
      // Background subagents report through task notifications, and each one starts another parent turn.
      // Keep reading past a result until no task is running and no notification is still being answered.
      const tasks = new Set<string>();
      const texts: string[] = [];
      let notified = false;
      const iterator = stream[Symbol.asyncIterator]();
      const idle = Symbol('idle');
      try {
        while (true) {
          const settling = texts.length > 0;
          const pending = iterator.next();
          pending.catch(() => {});
          const next = await (settling && tasks.size === 0
            ? Promise.race([pending, new Promise<typeof idle>(resolve => setTimeout(() => resolve(idle), 10_000))])
            : pending);
          if (next === idle) break;
          if (next.done) {
            if (settling) break;
            throw new Error('Claude stream ended without a result');
          }
          const msg = next.value;
          emit('in', msg.type, msg);
          if (msg.type === 'system' && msg.subtype === 'task_started') tasks.add(msg.task_id);
          if (msg.type === 'system' && msg.subtype === 'task_notification' && !msg.reason) {
            tasks.delete(msg.task_id);
            notified = true;
          }
          if (opts.mcpServers && msg.type === 'system' && msg.subtype === 'init') {
            const servers = await stream.mcpServerStatus().catch(() => []);
            emit('in', 'mcp/list', { session_id: id, servers });
          }
          if (msg.type === 'assistant') {
            for (const block of msg.message.content) {
              if (block.type !== 'tool_use') continue;
              const known = ['Read', 'Write', 'Skill', 'Agent', 'SendMessage', 'AskUserQuestion', 'mcp__fixture__report_stage'];
              emit('in', 'tool/' + (known.includes(block.name) ? block.name : 'other'),
                { session_id: id, parent_tool_use_id: msg.parent_tool_use_id, tool_use_id: block.id });
            }
          }
          if (msg.type !== 'result') continue;
          if (msg.subtype !== 'success' || msg.is_error || msg.session_id !== id) throw new Error('Claude turn failed');
          state.resume = true;
          texts.push(msg.structured_output === undefined ? msg.result : JSON.stringify(msg.structured_output));
          if (tasks.size === 0 && !notified) break;
          notified = false;
        }
        const text = texts[texts.length - 1];
        return texts.length > 1 ? { id, text, turns: texts } : { id, text };
      } finally {
        clearTimeout(timer);
        release();
        active.delete(id);
        stream.close();
      }
    },
    async history(id) {
      const messages = await getSessionMessages(id, { dir: session(id).cwd });
      emit('in', 'session/history', { session_id: id });
      return messages.flatMap(m => {
        const content = (m.message as { content?: unknown })?.content;
        if (typeof content === 'string') return [content];
        return Array.isArray(content) ? content.flatMap(c =>
          c?.type === 'text' && typeof c.text === 'string' ? [c.text as string] : []) : [];
      });
    },
    async resume(id, cwd) {
      options(cwd);
      sessions.set(id, { cwd, resume: true });
    },
    async interrupt(id) {
      const stream = active.get(id);
      if (!stream) return;
      await stream.interrupt();
      emit('in', 'interrupt/ack', { session_id: id });
    },
    async close() {
      cli = undefined;
      for (const stream of active.values()) stream.close();
      active.clear();
      sessions.clear();
    },
  };
}
