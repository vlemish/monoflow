import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { getSessionMessages, query, type Options, type Query } from '@anthropic-ai/claude-agent-sdk';
import type { EventSink, Provider } from '../contract.js';

export function createClaude(emit: EventSink): Provider {
  const sessions = new Map<string, { cwd: string; resume: boolean }>();
  const active = new Map<string, Query>();
  let cli: string | undefined;

  function options(cwd: string): Options {
    if (!cli) throw new Error('Claude is disconnected');
    if (Object.keys(process.env).some(key =>
      /^(ANTHROPIC_(API_KEY|AUTH_TOKEN|BASE_URL)|CLAUDE_CODE_(USE_.+|OAUTH_TOKEN))$/.test(key) && process.env[key]
    )) throw new Error('Remove alternative Claude authentication or routing overrides');
    return {
      cwd, pathToClaudeCodeExecutable: cli, settingSources: ['project'],
      permissionMode: 'dontAsk', tools: ['Read', 'Skill'], includePartialMessages: true,
      maxTurns: 4,
    };
  }

  function session(id: string) {
    const state = sessions.get(id);
    if (!state) throw new Error('Unknown Claude session');
    return state;
  }

  async function discover(cwd: string, kind: 'models' | 'skills') {
    const stream = query({ prompt: (async function* () {})(), options: options(cwd) });
    try {
      emit('out', kind, {});
      const names = kind === 'models'
        ? (await stream.supportedModels()).map(m => m.value)
        : (await stream.supportedCommands()).map(c => c.name);
      emit('in', kind, { count: names.length });
      return names;
    } finally { stream.close(); }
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
        const status = JSON.parse(run(cli, ['auth', 'status', '--json']));
        if (!status.loggedIn || status.authMethod !== 'claude_ai' ||
            !/^(pro|max|ultra|team|enterprise)$/i.test(status.subscriptionType) ||
            (status.apiProvider && status.apiProvider !== 'firstParty')) throw new Error();
        emit('in', 'auth/subscription', {});
        return { version, auth: 'claude-subscription' };
      } catch {
        cli = undefined;
        throw new Error('Installed Claude Code subscription login could not be verified');
      }
    },
    models: () => discover(process.cwd(), 'models'),
    skills: cwd => discover(cwd, 'skills'),
    async start(cwd) {
      options(cwd);
      const id = randomUUID();
      sessions.set(id, { cwd, resume: false });
      return id;
    },
    async send(id, prompt) {
      const state = session(id);
      if (active.has(id)) throw new Error('Claude turn already active');
      const opts = options(state.cwd);
      emit('out', state.resume ? 'session/resume' : 'session/start', { session_id: id });
      const stream = query({ prompt, options: { ...opts, ...(state.resume ? { resume: id } : { sessionId: id }) } });
      active.set(id, stream);
      const timer = setTimeout(() => stream.close(), 60_000);
      try {
        for await (const msg of stream) {
          emit('in', msg.type, msg);
          if (msg.type !== 'result') continue;
          if (msg.subtype !== 'success' || msg.is_error || msg.session_id !== id) throw new Error('Claude turn failed');
          state.resume = true;
          return { id, text: msg.result };
        }
        throw new Error('Claude stream ended without a result');
      } finally {
        clearTimeout(timer);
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
