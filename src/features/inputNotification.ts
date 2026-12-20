import type { Task, Conversation } from '../domain/session.js';

export interface InputNotificationUi {
  visible: boolean;
  prompt: (message: string) => Promise<boolean>;
  open: () => void;
}

export async function notifyInput(
  task: Task,
  conversation: Conversation,
  approvalId: string,
  ui: InputNotificationUi,
): Promise<void> {
  if (ui.visible) return;

  const approvalIsPending = () =>
    conversation.approvals.some((approval) => approval.id === approvalId);
  if (!approvalIsPending()) return;

  const shouldOpen = await ui.prompt(`Approval requested in ${task.title} · ${conversation.title}`);
  if (shouldOpen && approvalIsPending()) ui.open();
}
