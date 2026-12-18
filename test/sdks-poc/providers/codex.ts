import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import type WebSocket from 'ws';
import type { Provider, EventSink, SessionReply } from '../contract.js';

type Spawn = () => ChildProcessWithoutNullStreams;
type Pending<T> = { resolve(value: T): void; reject(error: Error): void; timer: NodeJS.Timeout };
type Turn = Pending<SessionReply> & { text: string; turnId?: string };
const settings = { model: 'gpt-6-luna', modelProvider: 'openai', approvalPolicy: 'on-request', sandbox: 'read-only' };

export interface CodexClient extends Provider {
  turn(id: string, input: unknown[], options?: { model?: string; outputSchema?: unknown }): Promise<SessionReply>;
  rpc(method: string, params?: unknown): Promise<any>;
}
export type ServerCall = (method: string, params: any) => Promise<unknown>;
export function codexEnv() {
  const env = { ...process.env };
  delete env.OPENAI_API_KEY;
  delete env.CODEX_API_KEY;
  delete env.OPENAI_BASE_URL;
  return env;
}

export function createCodex(emit: EventSink, options: {
  spawn?: Spawn; socket?: () => Promise<WebSocket>; timeoutMs?: number; handle?: ServerCall; experimental?: boolean;
} = {}): CodexClient {
  const timeout = options.timeoutMs ?? 60_000;
  const pending = new Map<number, Pending<any>>();
  const turns = new Map<string, Turn>();
  let child: ChildProcessWithoutNullStreams | undefined;
  let socket: WebSocket | undefined;
  let seq = 0;

  function failAll(error: Error) {
    for (const item of [...pending.values(), ...turns.values()]) {
      clearTimeout(item.timer);
      item.reject(error);
    }
    pending.clear();
    turns.clear();
  }

  function write(message: unknown) {
    if (socket) return socket.send(JSON.stringify(message));
    if (!child) throw new Error('Codex disconnected');
    child.stdin.write(JSON.stringify(message) + '\n');
  }

  function request(method: string, params: unknown = {}): Promise<any> {
    if (!child && !socket) return Promise.reject(new Error('Codex disconnected'));
    const id = ++seq;
    emit('out', method, params);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('Codex request timed out: ' + method));
      }, timeout);
      pending.set(id, { resolve, reject, timer });
      write({ id, method, params });
    });
  }

  function onLine(line: string) {
    const { id, method, params = {}, result, error } = JSON.parse(line);
    if (!method) {
      const call = pending.get(id);
      if (!call) return;
      pending.delete(id);
      clearTimeout(call.timer);
      emit('in', error ? 'rpc/error' : 'rpc/result', {});
      if (error) call.reject(new Error('Codex RPC failed: ' + error.code));
      else call.resolve(result);
      return;
    }
    emit('in', method, params);
    // Server calls can reuse an outstanding client request's numeric ID.
    if (id != null) {
      if (options.handle) {
        const owner = socket ?? child;
        void options.handle(method, params).then(result => {
          if (owner !== (socket ?? child)) return;
          emit('out', 'rpc/response', {});
          write({ id, result });
        }).catch(() => {
          if (owner === (socket ?? child)) write({ id, error: { code: -32601, message: 'Unsupported by test client' } });
        });
        return;
      }
      const approval = ['item/commandExecution/requestApproval', 'item/fileChange/requestApproval'].includes(method);
      emit('out', approval ? 'approval/decline' : 'rpc/unsupported', {});
      write(approval ? { id, result: { decision: 'decline' } }
        : { id, error: { code: -32601, message: 'Unsupported by test client' } });
      return;
    }
    const turn = turns.get(params.threadId);
    if (!turn) return;
    const turnId = params.turnId ?? params.turn?.id;
    if (turn.turnId && turnId && turn.turnId !== turnId) return;
    if (method === 'turn/started') turn.turnId = turnId;
    if (method === 'item/agentMessage/delta') turn.text += params.delta;
    if (method === 'item/completed' && params.item?.type === 'agentMessage') turn.text = params.item.text;
    if (method !== 'turn/completed') return;
    clearTimeout(turn.timer);
    turns.delete(params.threadId);
    if (params.turn?.status !== 'completed') turn.reject(new Error('Codex turn failed or interrupted'));
    else turn.resolve({ id: params.threadId, text: turn.text });
  }

  return {
    rpc: request,
    async connect() {
      if (child || socket) throw new Error('Codex already connected');
      if (options.socket) {
        const ws = await options.socket();
        socket = ws;
        const disconnect = () => {
          if (ws !== socket) return;
          socket = undefined;
          failAll(new Error('Socket disconnected'));
          ws.terminate();
        };
        ws.on('close', disconnect);
        ws.on('error', disconnect);
        ws.on('message', data => {
          if (ws !== socket) return;
          try { onLine(data.toString()); } catch { disconnect(); }
        });
      } else {
        const env = codexEnv();
        const server = options.spawn?.() ?? spawn('codex', ['app-server'], { env });
        child = server;
        server.stderr.resume();
        const disconnected = () => {
          if (child !== server) return;
          child = undefined;
          failAll(new Error('Codex app-server disconnected'));
          server.kill();
        };
        server.on('error', disconnected);
        server.stdin.on('error', disconnected);
        server.on('exit', disconnected);
        createInterface({ input: server.stdout }).on('line', line => {
          if (server !== child) return;
          try { onLine(line); } catch { disconnected(); }
        });
      }
      try {
        const init = await request('initialize', { clientInfo: { name: 'monoflow', version: '0.1.0' }, capabilities: { experimentalApi: options.experimental ?? false } });
        write({ method: 'initialized' });
        const { account } = await request('account/read', { refreshToken: false });
        if (account?.type !== 'chatgpt') throw new Error('Codex requires ChatGPT authentication');
        return { version: init.userAgent?.match(/\d+\.\d+\.\d+/)?.[0] ?? 'unknown', auth: 'chatgpt' };
      } catch (error) { await this.close(); throw error; }
    },
    async models() {
      const ids: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await request('model/list', { cursor });
        for (const model of page.data) ids.push(model.id);
        cursor = page.nextCursor;
      } while (cursor);
      return ids;
    },
    async skills(cwd) {
      const { data } = await request('skills/list', { cwds: [cwd], forceReload: true });
      return data.flatMap((entry: { skills: { name: string }[] }) => entry.skills.map(s => s.name));
    },
    async start(cwd) {
      const { thread } = await request('thread/start', { cwd, ...settings });
      return thread.id;
    },
    send(id, prompt) { return this.turn(id, [{ type: 'text', text: prompt }]); },
    async turn(id, input, options = {}) {
      if (turns.has(id)) throw new Error('A Codex turn is already active');
      const reply = new Promise<SessionReply>((resolve, reject) => {
        const timer = setTimeout(() => {
          turns.delete(id);
          reject(new Error('Codex turn timed out'));
        }, timeout);
        turns.set(id, { resolve, reject, timer, text: '' });
      });
      const started = request('turn/start', { threadId: id, effort: 'medium', input, ...options })
        .then(({ turn }) => {
          const current = turns.get(id);
          if (current) current.turnId = turn.id;
        });
      try { return (await Promise.all([reply, started]))[0]; }
      finally {
        clearTimeout(turns.get(id)?.timer);
        turns.delete(id);
      }
    },
    async history(id) {
      const { thread } = await request('thread/read', { threadId: id, includeTurns: true });
      return thread.turns.flatMap((t: { items: { type: string; text: string }[] }) =>
        t.items.filter(item => item.type === 'agentMessage').map(item => item.text));
    },
    async resume(id, cwd) {
      const { thread } = await request('thread/resume', { threadId: id, cwd, ...settings });
      if (thread.id !== id) throw new Error('Codex resumed an unexpected thread');
    },
    async interrupt(id) {
      const turnId = turns.get(id)?.turnId;
      if (!turnId) throw new Error('No identified active Codex turn');
      await request('turn/interrupt', { threadId: id, turnId });
    },
    async close() {
      socket?.terminate();
      socket = undefined;
      const server = child;
      child = undefined;
      server?.kill();
      failAll(new Error('Codex app-server closed'));
    },
  };
}
