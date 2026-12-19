import { randomUUID } from 'node:crypto';
import type { Conversation, Task } from '../domain/session.js';
import type { WebviewMessage } from '../shared/protocol.js';

type Start = Extract<WebviewMessage, { type: 'create' | 'add' }>;
export function newConversation(input: Start): Conversation {
  if (!input.draft.text.trim()) throw Error('Enter a prompt.');
  return {
    id: randomUUID(),
    title: input.draft.text.trim().split('\n')[0].slice(0, 70),
    provider: input.provider,
    settings: input.settings,
    draft: input.draft,
    entries: [],
    approvals: [],
    status: 'idle',
  };
}
export function newTask(input: Extract<Start, { type: 'create' }>): Task {
  const first = newConversation(input);
  return {
    id: randomUUID(),
    root: input.root,
    title: input.title.trim() || first.title,
    references: [...new Set(input.references.map((s) => s.trim()).filter(Boolean))],
    updated: Date.now(),
    conversations: [first],
  };
}
export function recover(task: Task) {
  for (const c of task.conversations) {
    if (c.status === 'running' || c.status === 'waiting') {
      c.status = 'interrupted';
      c.approvals = [];
    }
  }
  return task;
}
