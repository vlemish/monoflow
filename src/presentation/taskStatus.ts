import type { Conversation } from '../domain/session.js';

const indicators = [
  ['waiting', 'Needs input', 'bell'],
  ['failed', 'Failed', 'error'],
  ['interrupted', 'Interrupted', 'debug-stop'],
  ['running', 'Running', 'sync~spin'],
] as const;

export function taskStatus(conversations: Pick<Conversation, 'status'>[]) {
  const labels: string[] = [];
  let icon: string = 'checklist';

  for (const [status, label, symbol] of indicators) {
    const count = conversations.filter((conversation) => conversation.status === status).length;
    if (!count) continue;

    if (!labels.length) icon = symbol;
    labels.push(`${label} (${count})`);
  }

  return { label: labels.join(' · ') || 'Idle', icon };
}
