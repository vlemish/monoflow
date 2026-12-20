import { expect, it, vi } from 'vitest';
import { newTask } from './tasks.js';
import { notifyInput } from './inputNotification.js';

const options = {
  type: 'create' as const,
  title: 'Project task',
  provider: 'claude' as const,
  root: '/repo',
  settings: { model: '', permission: 'default' as const },
  references: [],
  draft: { text: 'Hello', attachments: [] },
};

it('prompts with task and conversation names and opens when approval remains pending', async () => {
  const task = newTask(options);
  const conversation = task.conversations[0];
  conversation.title = 'Review';
  conversation.approvals.push({ id: 'approval-1', title: 'Run command', detail: '' });
  const prompt = vi.fn().mockResolvedValue(true);
  const open = vi.fn();

  await notifyInput(task, conversation, 'approval-1', { visible: false, prompt, open });

  expect(prompt).toHaveBeenCalledWith('Approval requested in Project task · Review');
  expect(open).toHaveBeenCalledOnce();
});

it('suppresses visible UI and does not navigate after the approval expires', async () => {
  const task = newTask(options);
  const conversation = task.conversations[0];
  conversation.approvals.push({ id: 'approval-1', title: 'Run command', detail: '' });
  const prompt = vi.fn().mockResolvedValue(true);
  const open = vi.fn();

  await notifyInput(task, conversation, 'approval-1', { visible: true, prompt, open });
  expect(prompt).not.toHaveBeenCalled();

  prompt.mockImplementation(async () => {
    conversation.approvals = [];
    return true;
  });
  await notifyInput(task, conversation, 'approval-1', { visible: false, prompt, open });
  expect(open).not.toHaveBeenCalled();
});
