import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { getSessionMessages, query, type Options, type Query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { EventSink, Provider, SessionReply } from '../contract.js';

export interface ClaudeClient extends Provider {
  run(id: string, prompt: string, settings?: Options): Promise<SessionReply>;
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

  async function inspect(cwd: string) {
    let release!: () => void;
    const done = new Promise<void>(resolve => { release = resolve; });
    const stream = query({ prompt: (async function* () { await done; })(), options: options(cwd) });
    const timer = setTimeout(() => stream.close(), 30_000);
    try {
      emit('out', 'discovery', {});
      const [models, commands, agents] = await Promise.all([
        stream.supportedModels(), stream.supportedCommands(), stream.supportedAgents(),
      ]);
      emit('in', 'discovery', {});
      return { models, commands, agents };
    } finally { clearTimeout(timer); release(); stream.close(); }
  }

  return {
    async connect() {
      const run = (bin: string, args: string[]) =>
        execFileSync(bin, args, { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
      try {
        cli = run(process.platform === 'win32' ? 'where' : 'which', ['claude']).split(/\r?\n/)[0];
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
      const stream = query({ prompt: opts.canUseTool ? input() : prompt, options: { ...opts, ...(state.resume ? { resume: id } : { sessionId: id }) } });
      active.set(id, stream);
      const timer = setTimeout(() => stream.close(), 60_000);
      try {
        for await (const msg of stream) {
          emit('in', msg.type, msg);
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
          return { id, text: msg.structured_output === undefined ? msg.result : JSON.stringify(msg.structured_output) };
        }
        throw new Error('Claude stream ended without a result');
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
    async interrupt(id) { active.get(id)?.close(); },
    async close() {
      cli = undefined;
      for (const stream of active.values()) stream.close();
      active.clear();
      sessions.clear();
    },
  };
}
