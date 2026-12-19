import { randomUUID } from 'node:crypto';
import type { Task, Conversation, Entry, Draft, Attachment } from '../domain/session.js';
import type { Agents, AgentEvent } from '../ports/agent.js';

interface ActiveTurn {
  id: string;
  controller: AbortController;
  pendingDecisions: Map<string, (allow: boolean) => void>;
  root: string;
  conversation: Conversation;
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
  if (lastEntry?.kind === 'assistant' && lastEntry.turn === turn.id) {
    lastEntry.text += text;
    return;
  }

  appendEntry(turn, { kind: 'assistant', text });
}

export class Execution {
  private activeTurns = new Map<string, ActiveTurn>();

  constructor(
    private agents: Agents,
    private save: (task: Task) => Promise<void>,
    private refresh: () => void,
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

  dispose() {
    for (const conversationId of this.activeTurns.keys()) this.stop(conversationId);
    for (const agent of Object.values(this.agents)) agent.dispose();
  }

  async start(task: Task, conversation: Conversation) {
    const draft = conversation.draft;
    const turn = this.beginTurn(task, conversation, draft);

    try {
      await this.save(task);
      await this.runProvider(task, turn, draft);
      conversation.status = 'idle';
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
      root: task.root,
      conversation,
    };
    this.activeTurns.set(conversation.id, turn);

    appendEntry(turn, { kind: 'user', text: draft.text, attachments: draft.attachments });
    conversation.draft = { text: '', attachments: [] };
    conversation.status = 'running';
    this.refresh();

    return turn;
  }

  private async runProvider(task: Task, turn: ActiveTurn, draft: Draft) {
    const {
      conversation,
      controller: { signal },
    } = turn;
    signal.throwIfAborted();

    const agent = this.agents[conversation.provider];
    const events = agent.run({
      id: conversation.id,
      root: task.root,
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
    }
  }

  private async applyEvent(task: Task, turn: ActiveTurn, event: AgentEvent) {
    switch (event.type) {
      case 'session':
        turn.conversation.sessionId = event.id;
        await this.save(task);
        return;
      case 'tool':
        appendEntry(turn, {
          kind: 'tool',
          title: event.title,
          text: event.text,
          files: event.files,
        });
        return;
      case 'delta':
        appendAssistantText(turn, event.text);
    }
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
        if (!conversation.approvals.length) conversation.status = 'running';

        const decision = allow ? 'Allowed once: ' : 'Denied: ';
        appendEntry(turn, { kind: 'notice', text: decision + title });
        this.refresh();
        resolve(allow);
      });

      conversation.approvals.push({ id: approvalId, title, detail });
      conversation.status = 'waiting';
      this.refresh();
    });
  }

  private recordFailure(turn: ActiveTurn, draft: Draft, error: unknown) {
    const { conversation } = turn;
    conversation.status = 'failed';
    appendEntry(turn, { kind: 'error', text: String(error) });

    if (!conversation.draft.text && !conversation.draft.attachments.length)
      conversation.draft = draft;
  }

  private finishTurn(turn: ActiveTurn) {
    const { conversation } = turn;
    turn.pendingDecisions.forEach((answer) => answer(false));
    if (turn.controller.signal.aborted) conversation.status = 'interrupted';
    if (conversation.status === 'running') conversation.status = 'failed';

    this.activeTurns.delete(conversation.id);
    this.refresh();
  }
}
