import { randomUUID } from 'node:crypto';
import { ConversationStatus } from '../domain/session.constants.js';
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
    status: ConversationStatus.Idle,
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
    git: input.git,
    title: input.title.trim() || initialConversation.title,
    references: normalizeReferences(input.references),
    updated: Date.now(),
    conversations: [initialConversation],
  };
}

export function updateTask(
  task: Task,
  action: { type: 'rename'; title: string } | { type: 'archive' } | { type: 'restore' },
): Task {
  if (action.type === 'rename') {
    const title = action.title.trim();
    if (!title) throw Error('Enter a task name.');

    return { ...task, title };
  }

  if (action.type === 'archive') {
    if (
      task.conversations.some(
        ({ status }) =>
          status === ConversationStatus.Running || status === ConversationStatus.Waiting,
      )
    ) {
      throw Error('Stop active conversations before archiving this task.');
    }

    return { ...task, archived: true };
  }

  return { ...task, archived: false };
}

export function recover(task: Task) {
  for (const conversation of task.conversations) {
    if (
      conversation.status === ConversationStatus.Running ||
      conversation.status === ConversationStatus.Waiting
    ) {
      conversation.status = ConversationStatus.Interrupted;
      conversation.approvals = [];
    }
  }

  return task;
}
