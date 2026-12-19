import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { EventEmitter, on } from 'node:events';
import type { Agent, AgentEvent, Run } from '../ports/agent.js';

interface Result {
  data?: { id: string }[];
  nextCursor?: string;
  thread?: { id: string };
  turn?: { id: string };
  account?: { type: string };
}
interface Notification {
  method: string;
  id?: number | string;
  params: {
    threadId: string;
    turnId?: string;
    delta?: string;
    item?: { type: string; command?: string; text?: string; changes?: { path: string }[] };
    turn?: { id?: string; status: string; error?: { message: string } };
  };
}
type Listener = { request: Run; events: EventEmitter };
type Pending = { resolve: (value: Result) => void; reject: (error: Error) => void };
export class Codex implements Agent {
  private child?: ChildProcessWithoutNullStreams;
  private ready?: Promise<void>;
  private seq = 0;
  private pending = new Map<number, Pending>();
  private threads = new Map<string, Listener>();
  constructor(
    private executable: string,
    private launch = () => spawn(this.executable, ['app-server']),
  ) {}
  private write(message: unknown) {
    this.child?.stdin.write(JSON.stringify(message) + '\n');
  }
  private rpc(method: string, params: unknown = {}): Promise<Result> {
    if (!this.child) return Promise.reject(Error('Codex disconnected'));
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(Error('Codex timed out: ' + method));
      }, 60000);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      this.write({ id, method, params });
    });
  }
  private async connect() {
    const child = this.launch();
    this.child = child;
    child.stderr.resume();
    const fail = (error: Error) => {
      if (this.child === child) this.shutdown(error);
    };
    child.once('error', fail);
    child.stdin.on('error', fail);
    child.once('exit', () =>
      fail(Error('Codex App Server stopped. Check the executable and run codex login.')),
    );
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (this.child !== child) return;
      try {
        const msg = JSON.parse(line);
        if (msg.method) {
          this.route(msg, child);
          return;
        }
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) p?.reject(Error(msg.error.message));
        else p?.resolve(msg.result);
      } catch {
        fail(Error('Invalid Codex App Server response'));
      }
    });
    try {
      await this.rpc('initialize', {
        clientInfo: { name: 'monoflow', version: '0.1.0' },
        capabilities: {},
      });
      this.write({ method: 'initialized' });
      const { account } = await this.rpc('account/read', { refreshToken: false });
      if (!account) throw Error('Sign in with codex login and retry.');
    } catch (error) {
      fail(error as Error);
      throw error;
    }
  }
  private route(msg: Notification, child: ChildProcessWithoutNullStreams) {
    const { method, params, id } = msg;
    const listener = this.threads.get(params?.threadId);
    if (id === undefined) {
      listener?.events.emit('message', msg);
      return;
    }
    if (
      !listener ||
      !['item/commandExecution/requestApproval', 'item/fileChange/requestApproval'].includes(method)
    ) {
      this.write({ id, error: { code: -32601, message: 'Unsupported request' } });
      return;
    }
    const { request } = listener;
    const answer = (allow: boolean) => {
      if (this.child === child)
        this.write({
          id,
          result: {
            decision:
              allow && !request.signal.aborted && this.threads.get(params.threadId) === listener
                ? 'accept'
                : 'decline',
          },
        });
    };
    if (request.settings.permission === 'read-only') return answer(false);
    void request
      .approve(
        method.includes('commandExecution') ? 'Run command?' : 'Allow file changes?',
        JSON.stringify(params, null, 2),
      )
      .then(answer, () => answer(false));
  }
  async models() {
    await (this.ready ??= this.connect());
    const names: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.rpc('model/list', { cursor });
      for (const model of page.data ?? []) names.push(model.id);
      cursor = page.nextCursor;
    } while (cursor);
    return names;
  }
  async *run(request: Run): AsyncIterable<AgentEvent> {
    await (this.ready ??= this.connect());
    request.signal.throwIfAborted();
    const { model, permission } = request.settings;
    const options = {
      cwd: request.root,
      ...(model ? { model } : {}),
      ...(permission === 'default'
        ? {}
        : {
            sandbox: permission,
            approvalPolicy: permission === 'read-only' ? 'never' : 'on-request',
          }),
    };
    const { thread } = request.sessionId
      ? await this.rpc('thread/resume', { ...options, threadId: request.sessionId })
      : await this.rpc('thread/start', options);
    if (!thread) throw Error('Codex did not return a thread');
    const threadId = thread.id;
    yield { type: 'session', id: threadId };
    request.signal.throwIfAborted();
    const events = new EventEmitter();
    if (this.threads.has(threadId)) throw Error('Codex thread already active');
    this.threads.set(threadId, { request, events });
    const stream = on(events, 'message');
    let turnId: string | undefined;
    const abort = () => {
      if (turnId) void this.rpc('turn/interrupt', { threadId, turnId }).catch(() => {});
      events.emit('message', Error('Interrupted'));
    };
    request.signal.addEventListener('abort', abort, { once: true });
    try {
      const { turn } = await this.rpc('turn/start', {
        threadId,
        ...(model ? { model } : {}),
        ...(permission === 'default'
          ? {}
          : {
              approvalPolicy: permission === 'read-only' ? 'never' : 'on-request',
              sandboxPolicy:
                permission === 'read-only'
                  ? { type: 'readOnly' }
                  : { type: 'workspaceWrite', writableRoots: [request.root], networkAccess: false },
            }),
        input: [{ type: 'text', text: request.prompt }],
      });
      if (!turn) throw Error('Codex did not start a turn');
      turnId = turn.id;
      if (request.signal.aborted) abort();
      let partial = false;
      for await (const [value] of stream) {
        if (value instanceof Error) throw value;
        const { method, params } = value as Notification;
        if (params.turnId && params.turnId !== turnId) continue;
        if (params.turn?.id && params.turn.id !== turnId) continue;
        const item = params.item;
        if (method === 'item/agentMessage/delta' && params.delta) {
          partial = true;
          yield { type: 'delta', text: params.delta };
        } else if (method === 'item/completed' && item?.type === 'agentMessage') {
          if (!partial && item.text) yield { type: 'delta', text: item.text };
          partial = false;
        } else if (
          item &&
          ['item/started', 'item/completed'].includes(method) &&
          !['userMessage', 'agentMessage', 'reasoning'].includes(item.type)
        ) {
          yield {
            type: 'tool',
            title:
              (method === 'item/started' ? 'Started ' : 'Finished ') + (item.command || item.type),
            text: JSON.stringify(item, null, 2),
            files: item.changes?.map((c) => c.path),
          };
        } else if (method === 'turn/completed') {
          if (params.turn?.status !== 'completed')
            throw Error(params.turn?.error?.message || 'Codex turn interrupted');
          return;
        }
      }
    } finally {
      request.signal.removeEventListener('abort', abort);
      await stream.return?.();
      this.threads.delete(threadId);
    }
  }
  private shutdown(error: Error) {
    const child = this.child;
    this.ready = undefined;
    this.child = undefined;
    child?.kill();
    for (const p of this.pending.values()) p.reject(error);
    this.pending.clear();
    for (const listener of this.threads.values()) listener.events.emit('message', error);
  }
  dispose() {
    this.shutdown(Error('Codex disposed'));
  }
}
