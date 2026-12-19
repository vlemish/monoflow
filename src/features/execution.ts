import { randomUUID } from 'node:crypto';
import type { Task, Conversation, Entry } from '../domain/session.js';
import type { Agents } from '../ports/agent.js';

type Active = {
  controller: AbortController;
  answers: Map<string, (allow: boolean) => void>;
  root: string;
};

export class Execution {
  private active = new Map<string, Active>();
  constructor(
    private agents: Agents,
    private save: (task: Task) => Promise<void>,
    private refresh: () => void,
  ) {}
  busy(root: string) {
    return [...this.active.values()].some((run) => run.root === root);
  }
  stop(id: string) {
    const run = this.active.get(id);
    run?.controller.abort();
    run?.answers.forEach((answer) => answer(false));
  }
  answer(id: string, key: string, allow: boolean) {
    const answer = this.active.get(id)?.answers.get(key);
    if (!answer) throw Error('This approval has expired.');
    answer(allow);
  }
  dispose() {
    for (const id of this.active.keys()) this.stop(id);
    for (const agent of Object.values(this.agents)) agent.dispose();
  }
  async start(task: Task, c: Conversation) {
    if (this.active.has(c.id)) throw Error('This conversation is already running.');
    const draft = c.draft;
    if (!draft.text.trim()) throw Error('Enter a message.');
    const turn = randomUUID();
    const run: Active = { controller: new AbortController(), answers: new Map(), root: task.root };
    this.active.set(c.id, run);
    const signal = run.controller.signal;
    const add = (entry: Omit<Entry, 'turn'>) => c.entries.push({ ...entry, turn });
    const approve = (title: string, detail: string) =>
      new Promise<boolean>((resolve) => {
        if (signal.aborted) return resolve(false);
        const id = randomUUID();
        run.answers.set(id, (allow) => {
          run.answers.delete(id);
          c.approvals = c.approvals.filter((a) => a.id !== id);
          if (!c.approvals.length) c.status = 'running';
          add({ kind: 'notice', text: (allow ? 'Allowed once: ' : 'Denied: ') + title });
          this.refresh();
          resolve(allow);
        });
        c.approvals.push({ id, title, detail });
        c.status = 'waiting';
        this.refresh();
      });
    add({ kind: 'user', text: draft.text, attachments: draft.attachments });
    c.draft = { text: '', attachments: [] };
    c.status = 'running';
    this.refresh();
    try {
      await this.save(task);
      signal.throwIfAborted();
      const context = [
        ...task.references.map((ref) => 'Task reference: ' + ref),
        ...draft.attachments.map(
          (file) =>
            'File: ' +
            file.path +
            (file.line ? ' line ' + file.line : '') +
            (file.text === undefined ? '' : '\n' + file.text),
        ),
      ];
      const prompt = [draft.text, ...context].join('\n\n');
      for await (const event of this.agents[c.provider].run({
        id: c.id,
        root: task.root,
        sessionId: c.sessionId,
        prompt,
        settings: c.settings,
        signal,
        approve,
      })) {
        if (signal.aborted) break;
        if (event.type === 'session') {
          c.sessionId = event.id;
          await this.save(task);
        } else if (event.type === 'tool') {
          add({ kind: 'tool', title: event.title, text: event.text, files: event.files });
        } else {
          const last = c.entries.at(-1);
          if (last?.kind === 'assistant' && last.turn === turn) last.text += event.text;
          else add({ kind: 'assistant', text: event.text });
        }
        this.refresh();
      }
      c.status = 'idle';
    } catch (error) {
      if (!signal.aborted) {
        c.status = 'failed';
        add({ kind: 'error', text: String(error) });
        if (!c.draft.text && !c.draft.attachments.length) c.draft = draft;
      }
    } finally {
      run.answers.forEach((answer) => answer(false));
      if (signal.aborted) c.status = 'interrupted';
      if (c.status === 'running') c.status = 'failed';
      this.active.delete(c.id);
      this.refresh();
      await this.save(task);
    }
  }
}
