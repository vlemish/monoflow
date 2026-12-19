import { randomUUID } from 'node:crypto';
import type { Conversation, Task } from '../domain/session.js';
import type { WebviewMessage } from '../shared/protocol.js';

type ConversationInput = Extract<WebviewMessage, { type: 'create' | 'add' }>;

export function newConversation(input: ConversationInput): Conversation {
  const prompt = input.draft.text.trim();
  if (!prompt) throw Error('Enter a prompt.');

  return {
    id: randomUUID(),
    title: prompt.split('\n')[0].slice(0, 70),
    provider: input.provider,
    settings: input.settings,
    draft: input.draft,
    entries: [],
    approvals: [],
    status: 'idle',
  };
}

function normalizeReferences(references: string[]) {
  const trimmed = references.map((reference) => reference.trim()).filter(Boolean);
  return [...new Set(trimmed)];
}

export function newTask(input: Extract<ConversationInput, { type: 'create' }>): Task {
  const initialConversation = newConversation(input);

  return {
    id: randomUUID(),
    root: input.root,
    title: input.title.trim() || initialConversation.title,
    references: normalizeReferences(input.references),
    updated: Date.now(),
    conversations: [initialConversation],
  };
}

export function recover(task: Task) {
  for (const conversation of task.conversations) {
    if (conversation.status === 'running' || conversation.status === 'waiting') {
      conversation.status = 'interrupted';
      conversation.approvals = [];
    }
  }

  return task;
}
