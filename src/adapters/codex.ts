import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { EventEmitter, on } from 'node:events';
import type { Agent, AgentEvent, Run } from '../ports/agent.js';
import type { CodexNotification, CodexRpcResult } from './codex.protocol.js';
import {
  CodexApprovalDecision,
  CodexApprovalPolicy,
  CodexItemType,
  CodexMethod,
  CodexSandboxType,
  CodexTurnStatus,
} from './codex.protocol.js';
import { PermissionMode } from '../domain/session.constants.js';
import type { ModelOption } from '../domain/session.js';
import { AgentEventType } from '../ports/agent.js';

type ThreadListener = { request: Run; events: EventEmitter };

type PendingRequest = { resolve: (value: CodexRpcResult) => void; reject: (error: Error) => void };

function isApprovalMethod(method: string): boolean {
  return (
    method === CodexMethod.CommandApproval ||
    method === CodexMethod.FileChangeApproval ||
    method === CodexMethod.PermissionsApproval
  );
}

function isToolItem(type: string): boolean {
  return (
    type !== CodexItemType.UserMessage &&
    type !== CodexItemType.AgentMessage &&
    type !== CodexItemType.Reasoning
  );
}

function createToolEvent(
  method: string,
  item: NonNullable<CodexNotification['params']['item']>,
): AgentEvent {
  const action = method === CodexMethod.ItemStarted ? 'Started ' : 'Finished ';
  return {
    type: AgentEventType.Tool,
    title: action + (item.command || item.type),
    text: JSON.stringify(item, null, 2),
    files: item.changes?.map((change) => change.path),
  };
}

export class Codex implements Agent {
  private child?: ChildProcessWithoutNullStreams;
  private ready?: Promise<void>;
  private nextRequestId = 0;
  private pendingRequests = new Map<number, PendingRequest>();
  private activeThreads = new Map<string, ThreadListener>();

  constructor(
    private executable: string,
    private launch = () => spawn(this.executable, ['app-server']),
  ) {}

  private write(message: unknown) {
    this.child?.stdin.write(JSON.stringify(message) + '\n');
  }

  private rpc(method: string, params: unknown = {}): Promise<CodexRpcResult> {
    if (!this.child) return Promise.reject(Error('Codex disconnected'));
    const id = ++this.nextRequestId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(Error('Codex timed out: ' + method));
      }, 60000);

      this.pendingRequests.set(id, {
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
        const message = JSON.parse(line);
        if (message.method) {
          this.routeNotification(message, child);
          return;
        }
        const pendingRequest = this.pendingRequests.get(message.id);
        this.pendingRequests.delete(message.id);
        if (message.error) pendingRequest?.reject(Error(message.error.message));
        else pendingRequest?.resolve(message.result);
      } catch {
        fail(Error('Invalid Codex App Server response'));
      }
    });

    try {
      await this.rpc(CodexMethod.Initialize, {
        clientInfo: { name: 'monoflow', version: '0.1.0' },
        capabilities: { experimentalApi: true },
      });

      this.write({ method: CodexMethod.Initialized });

      const { account } = await this.rpc(CodexMethod.AccountRead, { refreshToken: false });
      if (!account) throw Error('Sign in with codex login and retry.');
    } catch (error) {
      fail(error as Error);
      throw error;
    }
  }

  private routeNotification(message: CodexNotification, child: ChildProcessWithoutNullStreams) {
    const { method, params, id } = message;
    const listener = this.activeThreads.get(params?.threadId);

    if (id === undefined) {
      listener?.events.emit('message', message);
      return;
    }
    if (!listener || !isApprovalMethod(method)) {
      this.write({ id, error: { code: -32601, message: 'Unsupported request' } });
      return;
    }

    const { request } = listener;
    const answer = (allow: boolean) => {
      if (this.child !== child) return;

      const stillActive =
        !request.signal.aborted && this.activeThreads.get(params.threadId) === listener;
      if (method === CodexMethod.PermissionsApproval) {
        const permissions = allow && stillActive ? params.permissions : {};
        this.write({ id, result: { permissions, scope: 'turn' } });
        return;
      }

      const decision =
        allow && stillActive ? CodexApprovalDecision.Accept : CodexApprovalDecision.Decline;
      this.write({ id, result: { decision } });
    };

    if (request.settings.permission === PermissionMode.ReadOnly) return answer(false);
    let title = 'Allow additional access for this turn?';
    if (method === CodexMethod.CommandApproval) title = 'Run command?';
    if (method === CodexMethod.FileChangeApproval) title = 'Allow file changes?';

    void request.approve(title, JSON.stringify(params, null, 2)).then(answer, () => answer(false));
  }

  private async readModelSettings(root: string) {
    try {
      const { config } = await this.rpc(CodexMethod.ConfigRead, {
        cwd: root,
        includeLayers: false,
      });
      return config;
    } catch {
      // Older servers may only supply the catalog default.
      return undefined;
    }
  }

  async models(root: string): Promise<ModelOption[]> {
    await (this.ready ??= this.connect());

    const config = await this.readModelSettings(root);
    const configuredEffort = config?.model_reasoning_effort;
    const models: ModelOption[] = [];
    let cursor: string | undefined;

    do {
      const page = await this.rpc(CodexMethod.ModelList, { cursor });
      for (const model of page.data ?? []) {
        const efforts = (model.supportedReasoningEfforts ?? []).map(
          ({ reasoningEffort }) => reasoningEffort,
        );
        const defaultEffort =
          configuredEffort && efforts.includes(configuredEffort)
            ? configuredEffort
            : model.defaultReasoningEffort;

        models.push({
          id: model.id,
          efforts,
          defaultEffort,
          isDefault: config?.model ? model.id === config.model : Boolean(model.isDefault),
        });
      }
      cursor = page.nextCursor;
    } while (cursor);

    return models;
  }

  private createTurnOptions(request: Run) {
    const { model, permission } = request.settings;
    const options: Record<string, unknown> = approvalOptions(request);
    if (model) options.model = model;
    if (request.settings.effort) options.effort = request.settings.effort;

    if (!request.repositoryFree && permission !== PermissionMode.Default) {
      options.sandboxPolicy = createSandboxPolicy(request.root, permission);
    }

    return options;
  }

  private async openThread(request: Run) {
    const { model, permission } = request.settings;
    const approvals = approvalOptions(request);
    const profile = request.repositoryFree ? repositoryFreeOptions(request) : undefined;
    const options = {
      cwd: request.root,
      ...approvals,
      ...(model && { model }),
      ...(profile ?? (permission !== PermissionMode.Default && { sandbox: permission })),
    };

    let response = request.sessionId
      ? await this.rpc(CodexMethod.ThreadResume, { ...options, threadId: request.sessionId })
      : await this.rpc(CodexMethod.ThreadStart, options);

    // A loaded thread can return its previous settings despite resume overrides.
    const reviewer = approvals.approvalsReviewer;
    if (
      request.sessionId &&
      reviewer &&
      response.approvalsReviewer &&
      (response.approvalsReviewer !== reviewer ||
        (profile && response.activePermissionProfile?.id !== profile.permissions))
    ) {
      const threadId = request.sessionId;
      if (this.activeThreads.has(threadId)) throw Error('Codex session is already running');
      await this.rpc(CodexMethod.ThreadUnsubscribe, { threadId });
      request.signal.throwIfAborted();
      response = await this.rpc(CodexMethod.ThreadResume, { ...options, threadId });
    }

    if (!response.thread) throw Error('Codex did not return a thread');
    verifyReviewer(reviewer, response.approvalsReviewer);
    if (
      request.repositoryFree &&
      (response.activePermissionProfile?.id !== profile?.permissions ||
        response.approvalsReviewer !== 'user' ||
        response.cwd !== request.root)
    )
      throw Error(
        'Codex did not confirm the task directory and permissions. Update Codex before retrying.',
      );

    return response.thread.id;
  }

  async *run(request: Run): AsyncIterable<AgentEvent> {
    await (this.ready ??= this.connect());
    request.signal.throwIfAborted();

    const threadId = await this.openThread(request);
    yield { type: AgentEventType.Session, id: threadId };
    request.signal.throwIfAborted();

    const events = new EventEmitter();
    if (this.activeThreads.has(threadId)) throw Error('Codex thread already active');
    this.activeThreads.set(threadId, { request, events });

    const stream = on(events, 'message');

    let turnId: string | undefined;
    const abort = () => {
      if (turnId) void this.rpc(CodexMethod.TurnInterrupt, { threadId, turnId }).catch(() => {});
      events.emit('message', Error('Interrupted'));
    };
    request.signal.addEventListener('abort', abort, { once: true });

    try {
      const turnOptions = this.createTurnOptions(request);
      const { turn } = await this.rpc(CodexMethod.TurnStart, {
        threadId,
        ...turnOptions,
        input: [{ type: CodexItemType.Text, text: request.prompt }],
      });

      if (!turn) throw Error('Codex did not start a turn');
      turnId = turn.id;
      if (request.signal.aborted) abort();

      yield* this.readTurnEvents(stream, turnId);
    } finally {
      request.signal.removeEventListener('abort', abort);
      await stream.return?.();
      this.activeThreads.delete(threadId);
    }
  }

  private async *readTurnEvents(
    stream: AsyncIterable<unknown[]>,
    turnId: string,
  ): AsyncIterable<AgentEvent> {
    let receivedTextDelta = false;
    for await (const [value] of stream) {
      if (value instanceof Error) throw value;
      const { method, params } = value as CodexNotification;
      if (params.turnId && params.turnId !== turnId) continue;
      if (params.turn?.id && params.turn.id !== turnId) continue;

      const item = params.item;

      switch (method) {
        case CodexMethod.AgentMessageDelta:
          if (params.delta) {
            receivedTextDelta = true;
            yield { type: AgentEventType.Delta, text: params.delta };
          }
          break;
        case CodexMethod.ItemCompleted:
          if (item?.type === CodexItemType.AgentMessage) {
            if (!receivedTextDelta && item.text)
              yield { type: AgentEventType.Delta, text: item.text };
            receivedTextDelta = false;
          } else if (item && isToolItem(item.type)) {
            yield createToolEvent(method, item);
          }
          break;
        case CodexMethod.ItemStarted:
          if (item && isToolItem(item.type)) yield createToolEvent(method, item);
          break;
        case CodexMethod.TurnCompleted:
          if (params.turn?.status !== CodexTurnStatus.Completed)
            throw Error(params.turn?.error?.message || 'Codex turn interrupted');
          return;
        default:
          break;
      }
    }
  }

  private shutdown(error: Error) {
    const child = this.child;
    this.ready = undefined;
    this.child = undefined;
    child?.kill();

    for (const pendingRequest of this.pendingRequests.values()) pendingRequest.reject(error);
    this.pendingRequests.clear();
    for (const listener of this.activeThreads.values()) listener.events.emit('message', error);
  }

  dispose() {
    this.shutdown(Error('Codex disposed'));
  }
}

function approvalOptions({ settings, repositoryFree }: Run) {
  if (repositoryFree) {
    return {
      approvalPolicy:
        settings.permission === PermissionMode.ReadOnly
          ? CodexApprovalPolicy.Never
          : CodexApprovalPolicy.OnRequest,
      approvalsReviewer: 'user',
    };
  }

  if (settings.permission === PermissionMode.Default) return {};
  if (settings.permission === PermissionMode.ReadOnly) {
    return { approvalPolicy: CodexApprovalPolicy.Never };
  }

  return {
    approvalPolicy: CodexApprovalPolicy.OnRequest,
    approvalsReviewer: settings.approvalsReviewer ?? 'user',
  };
}

function verifyReviewer(requested?: string, effective?: string) {
  if (!requested || requested === effective) return;
  // Older servers only supported manual review and omitted this field.
  if (requested === 'user' && effective === undefined) return;

  const mode = requested === 'user' ? 'manual' : 'automatic';
  throw Error(
    'Codex did not confirm ' +
      mode +
      ' approval review. Update Codex or choose another permission mode.',
  );
}

function createSandboxPolicy(root: string, permission: Run['settings']['permission']) {
  if (permission === PermissionMode.ReadOnly) return { type: CodexSandboxType.ReadOnly };
  return { type: CodexSandboxType.WorkspaceWrite, writableRoots: [root], networkAccess: false };
}

function repositoryFreeOptions(request: Run) {
  const { permission } = request.settings;
  const access = permission === PermissionMode.ReadOnly ? 'read' : 'write';
  const profile = 'monoflow-' + request.id + '-' + access;

  return {
    permissions: profile,
    config: {
      permissions: {
        [profile]: {
          filesystem: { ':minimal': 'read', [request.root]: access },
          network: { enabled: false },
        },
      },
    },
  };
}
