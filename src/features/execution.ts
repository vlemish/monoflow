import { randomUUID } from 'node:crypto';
import { ConversationStatus, EntryKind, NO_REPOSITORY } from '../domain/session.constants.js';
import type { Task, Conversation, Entry, Draft, Attachment } from '../domain/session.js';
import { AgentEventType, type Agents, type AgentEvent } from '../ports/agent.js';

interface ActiveTurn {
  id: string;
  controller: AbortController;
  pendingDecisions: Map<string, (allow: boolean) => void>;
  root: string;
  task: Task;
  conversation: Conversation;
  lastCheckpoint: number;
}

function formatAttachment(file: Attachment) {
  const location = file.line ? ' line ' + file.line : '';
  const content = file.text === undefined ? '' : '\n' + file.text;

  return 'File: ' + file.path + location + content;
}

function buildPrompt(task: Task, draft: Draft) {
  const references = task.references.map((reference) => 'Task reference: ' + reference);
  const attachments = draft.attachments.map(formatAttachment);

  return [draft.text, ...references, ...attachments].join('\n\n');
}

function appendEntry(turn: ActiveTurn, entry: Omit<Entry, 'turn'>) {
  turn.conversation.entries.push({ ...entry, turn: turn.id });
}

function appendAssistantText(turn: ActiveTurn, text: string) {
  const lastEntry = turn.conversation.entries.at(-1);
  if (lastEntry?.kind === EntryKind.Assistant && lastEntry.turn === turn.id) {
    lastEntry.text += text;
    return;
  }

  appendEntry(turn, { kind: EntryKind.Assistant, text });
}

export class Execution {
  private activeTurns = new Map<string, ActiveTurn>();
  private runningTurns = new Set<Promise<void>>();
  private closed = false;

  constructor(
    private agents: Agents,
    private save: (task: Task) => Promise<void>,
    private refresh: (statusChanged?: boolean) => void,
    private validateCheckout: (task: Task) => Promise<void>,
    private prepareDirectory?: (taskId: string) => Promise<string>,
    private notifyApproval?: (task: Task, conversation: Conversation, approvalId: string) => void,
  ) {}

  busy(root: string) {
    return [...this.activeTurns.values()].some((turn) => turn.root === root);
  }

  stop(conversationId: string) {
    const turn = this.activeTurns.get(conversationId);
    if (!turn) return;

    turn.controller.abort();
    turn.pendingDecisions.forEach((answer) => answer(false));
  }

  answer(conversationId: string, approvalId: string, allow: boolean) {
    const resolveDecision = this.activeTurns.get(conversationId)?.pendingDecisions.get(approvalId);
    if (!resolveDecision) throw Error('This approval has expired.');

    resolveDecision(allow);
  }

  async dispose() {
    this.closed = true;
    for (const conversationId of this.activeTurns.keys()) this.stop(conversationId);
    for (const agent of Object.values(this.agents)) agent.dispose();
    await Promise.allSettled(this.runningTurns);
  }

  start(task: Task, conversation: Conversation) {
    if (this.closed) return Promise.reject(Error('Execution host is closing'));

    const turnPromise = this.execute(task, conversation);
    this.runningTurns.add(turnPromise);
    void turnPromise.then(
      () => this.runningTurns.delete(turnPromise),
      () => this.runningTurns.delete(turnPromise),
    );
    return turnPromise;
  }

  private async execute(task: Task, conversation: Conversation) {
    const draft = conversation.draft;
    const turn = this.beginTurn(task, conversation, draft);

    try {
      await this.save(task);
      await this.runProvider(task, turn, draft);
      turn.controller.signal.throwIfAborted();

      conversation.status = ConversationStatus.Idle;
      conversation.completedAt = Date.now();
    } catch (error) {
      if (!turn.controller.signal.aborted) this.recordFailure(turn, draft, error);
    } finally {
      this.finishTurn(turn);
      await this.save(task);
    }
  }

  private beginTurn(task: Task, conversation: Conversation, draft: Draft): ActiveTurn {
    if (this.activeTurns.has(conversation.id)) throw Error('This conversation is already running.');
    if (!draft.text.trim()) throw Error('Enter a message.');

    const turn: ActiveTurn = {
      id: randomUUID(),
      controller: new AbortController(),
      pendingDecisions: new Map(),
      root: task.git?.worktree ?? task.root,
      task,
      conversation,
      lastCheckpoint: Date.now(),
    };
    this.activeTurns.set(conversation.id, turn);

    appendEntry(turn, { kind: EntryKind.User, text: draft.text, attachments: draft.attachments });
    conversation.draft = { text: '', attachments: [] };
    conversation.status = ConversationStatus.Running;
    this.refresh(true);

    return turn;
  }

  private async runProvider(task: Task, turn: ActiveTurn, draft: Draft) {
    const {
      conversation,
      controller: { signal },
    } = turn;
    signal.throwIfAborted();

    const agent = this.agents[conversation.provider];
    const repositoryFree = task.root === NO_REPOSITORY;
    if (!repositoryFree) await this.validateCheckout(task);
    const root = repositoryFree ? await this.prepareDirectory?.(task.id) : turn.root;
    if (!root) throw Error('Task directory unavailable.');
    signal.throwIfAborted();

    const events = agent.run({
      id: conversation.id,
      root,
      repositoryFree,
      sessionId: conversation.sessionId,
      prompt: buildPrompt(task, draft),
      settings: conversation.settings,
      signal,
      approve: (title, detail) => this.requestApproval(turn, title, detail),
    });

    for await (const event of events) {
      if (signal.aborted) break;

      await this.applyEvent(task, turn, event);
      this.refresh();

      if (Date.now() - turn.lastCheckpoint >= 1500) {
        await this.save(task);
        turn.lastCheckpoint = Date.now();
      }
    }
  }

  private async applyEvent(task: Task, turn: ActiveTurn, event: AgentEvent) {
    switch (event.type) {
      case AgentEventType.Session:
        await this.applySessionEvent(task, turn, event.id);
        return;
      case AgentEventType.Tool:
        this.applyToolEvent(turn, event);
        return;
      case AgentEventType.Delta:
        appendAssistantText(turn, event.text);
        return;
      default:
        this.assertUnreachable(event);
    }
  }

  private async applySessionEvent(task: Task, turn: ActiveTurn, sessionId: string): Promise<void> {
    turn.conversation.sessionId = sessionId;
    await this.save(task);
  }

  private applyToolEvent(
    turn: ActiveTurn,
    event: Extract<AgentEvent, { type: typeof AgentEventType.Tool }>,
  ): void {
    appendEntry(turn, {
      kind: EntryKind.Tool,
      title: event.title,
      text: event.text,
      files: event.files,
    });
  }

  private assertUnreachable(value: never): never {
    throw new Error(`Unsupported agent event: ${JSON.stringify(value)}`);
  }

  private requestApproval(turn: ActiveTurn, title: string, detail: string) {
    if (turn.controller.signal.aborted) return Promise.resolve(false);

    const approvalId = randomUUID();
    const { conversation } = turn;

    return new Promise<boolean>((resolve) => {
      turn.pendingDecisions.set(approvalId, (allow) => {
        turn.pendingDecisions.delete(approvalId);
        conversation.approvals = conversation.approvals.filter(
          (approval) => approval.id !== approvalId,
        );
        if (!conversation.approvals.length) conversation.status = ConversationStatus.Running;

        const decision = allow ? 'Allowed once: ' : 'Denied: ';
        appendEntry(turn, { kind: EntryKind.Notice, text: decision + title });
        this.refresh(true);
        resolve(allow);
      });

      conversation.approvals.push({ id: approvalId, title, detail });
      conversation.status = ConversationStatus.Waiting;
      this.refresh(true);
      this.notifyApproval?.(turn.task, conversation, approvalId);
    });
  }

  private recordFailure(turn: ActiveTurn, draft: Draft, error: unknown) {
    const { conversation } = turn;
    conversation.status = ConversationStatus.Failed;
    appendEntry(turn, {
      kind: EntryKind.Error,
      text: describeFailure(error, conversation.provider),
    });

    if (!conversation.draft.text && !conversation.draft.attachments.length)
      conversation.draft = draft;
  }

  private finishTurn(turn: ActiveTurn) {
    const { conversation } = turn;
    turn.pendingDecisions.forEach((answer) => answer(false));
    if (turn.controller.signal.aborted) conversation.status = ConversationStatus.Interrupted;
    if (conversation.status === ConversationStatus.Running)
      conversation.status = ConversationStatus.Failed;

    this.activeTurns.delete(conversation.id);
    this.refresh(true);
  }
}

function describeFailure(error: unknown, provider: string) {
  let message = error instanceof Error ? error.message : String(error);
  if (message.startsWith('{')) {
    try {
      message = JSON.parse(message)?.error?.message ?? message;
    } catch {
      // Keep plain CLI output when it is not JSON.
    }
  }

  if (/model.not.found|model is not supported|unknown model|invalid model/i.test(message)) {
    return message + ' Choose a supported model in the composer and retry.';
  }
  if (/ENOENT|not found in PATH/i.test(message)) {
    return (
      'Check monoflow.' + provider + 'Executable and install the ' + provider + ' CLI. ' + message
    );
  }
  if (/unauthorized|authentication|login required|not logged in|401/i.test(message)) {
    const loginCommand = provider === 'codex' ? 'codex login' : 'claude auth login';
    return message + ' Sign in with ' + loginCommand + ' and retry.';
  }
  return message;
}
