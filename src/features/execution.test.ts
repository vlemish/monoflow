import { it, expect, vi } from 'vitest';
import { newTask, newConversation } from './tasks.js';
import { Execution } from './execution.js';
import type { Agent } from '../ports/agent.js';
const start = {
  type: 'create' as const,
  title: 'Demo',
  provider: 'claude' as const,
  root: '/repo',
  settings: { model: '', permission: 'default' as const },
  references: ['A-1'],
  draft: { text: 'Hello', attachments: [] },
};
it('isolates approvals, interrupts and drafts for simultaneous turns', async () => {
  const task = newTask(start);
  const a = task.conversations[0],
    b = newConversation(start);
  task.conversations.push(b);
  const agent: Agent = {
    async *run(r) {
      expect(r.prompt).toContain('A-1');
      yield { type: 'session', id: r.id };
      if (await r.approve('command', 'test')) {
        yield { type: 'delta', text: 'o' };
        yield { type: 'delta', text: 'k' };
      }
    },
    dispose() {},
  };
  const execution = new Execution(
    { claude: agent, codex: agent },
    async () => {},
    () => {},
  );
  const first = execution.start(task, a),
    second = execution.start(task, b);
  await vi.waitFor(() => expect(b.status).toBe('waiting'));
  expect(execution.busy(task.root)).toBe(true);
  expect(() => execution.answer(a.id, b.approvals[0].id, true)).toThrow();
  execution.stop(a.id);
  execution.answer(b.id, b.approvals[0].id, true);
  await Promise.all([first, second]);
  expect(a.status).toBe('interrupted');
  expect(b.status).toBe('idle');
  expect(b.entries.at(-1)?.text).toBe('ok');
  expect(execution.busy(task.root)).toBe(false);
});
it('keeps failed prompt for retry', async () => {
  const task = newTask(start);
  const agent: Agent = {
    run() {
      throw Error('Login required');
    },
    dispose() {},
  };
  const execution = new Execution(
    { claude: agent, codex: agent },
    async () => {},
    () => {},
  );
  const [c] = task.conversations;
  await execution.start(task, c);
  expect(c.status).toBe('failed');
  expect(c.draft.text).toBe('Hello');
});
