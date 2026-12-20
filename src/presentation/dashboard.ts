import type { Task, Conversation } from '../domain/session.js';

export type DashboardItem = { task: Task; conversation: Conversation };

export function dashboardItems(tasks: Task[]) {
  const items = tasks.flatMap((task) =>
    task.conversations.map((conversation) => ({ task, conversation })),
  );
  const attention = items.filter(({ conversation }) =>
    ['waiting', 'failed', 'interrupted'].includes(conversation.status),
  );
  const running = items.filter(({ conversation }) => conversation.status === 'running');
  const completed = items
    .filter(
      ({ conversation }) =>
        conversation.status === 'idle' && conversation.completedAt !== undefined,
    )
    .sort(
      (left, right) => (right.conversation.completedAt ?? 0) - (left.conversation.completedAt ?? 0),
    );
  const recent = completed.slice(0, 10);
  const recentItems = new Set(recent);
  const older = items.filter(
    (item) => item.conversation.status === 'idle' && !recentItems.has(item),
  );
  return { attention, running, recent, older };
}
