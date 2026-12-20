import { expect, it, vi } from 'vitest';
import { Execution } from '../features/execution.js';
import type { Agent } from '../ports/agent.js';
import { newTask } from '../features/tasks.js';
import { dashboardItems } from './dashboard.js';
import { filterTasks } from './taskFilters.js';

function createTask(root: string) {
  return newTask({
    type: 'create',
    root,
    title: 'Task',
    provider: 'codex',
    references: [],
    settings: { model: '', permission: 'default' },
    draft: { text: 'Review', attachments: [] },
  });
}

it('keeps the precise waiting conversation visible while another runs in the same task', () => {
  const task = createTask('/one');
  const running = task.conversations[0];
  running.status = 'running';
  const waiting = { ...running, id: 'approval', status: 'waiting' as const, completedAt: 42 };
  task.conversations.push(waiting);

  const dashboard = dashboardItems([task]);

  expect(dashboard.attention).toEqual([{ task, conversation: waiting }]);
  expect(dashboard.running).toEqual([{ task, conversation: running }]);
  expect(dashboard.recent).toEqual([]);
});

it('takes the newest ten successes after filtering and preserves older sessions and drafts', () => {
  const task = createTask('/one');
  const draft = task.conversations[0];
  for (let completedAt = 1; completedAt <= 11; completedAt++) {
    task.conversations.push({ ...draft, id: String(completedAt), completedAt });
  }
  const other = createTask('/two');
  other.conversations[0].completedAt = 100;

  const filtered = filterTasks([other, task], {
    root: '/one',
    query: '',
    archive: 'active',
    provider: '',
    status: '',
  });
  const dashboard = dashboardItems(filtered);

  expect(dashboard.recent.map((item) => item.conversation.completedAt)).toEqual([
    11, 10, 9, 8, 7, 6, 5, 4, 3, 2,
  ]);
  expect(dashboard.older.map((item) => item.conversation.id)).toEqual([draft.id, '1']);
});

it('returns empty sections for an empty workspace', () => {
  expect(dashboardItems([])).toEqual({ attention: [], running: [], recent: [], older: [] });
});

it('updates the dashboard after answering one request across three active repositories', async () => {
  const tasks = ['/one', '/two', '/three'].map(createTask);
  let finishOtherRuns!: () => void;
  const otherRuns = new Promise<void>((resolve) => {
    finishOtherRuns = resolve;
  });
  const agent: Agent = {
    async *run(request) {
      if (request.root === '/two') {
        await request.approve('Edit', 'Apply changes');
      } else {
        await otherRuns;
      }

      yield { type: 'delta', text: 'Done' };
    },
    dispose() {},
  };
  let dashboard = dashboardItems(tasks);
  const execution = new Execution(
    { codex: agent, claude: agent },
    async () => {},
    () => {
      dashboard = dashboardItems(tasks);
    },
    async () => {},
  );

  const runs = tasks.map((task) => execution.start(task, task.conversations[0]));
  await vi.waitFor(() => expect(dashboard.attention).toHaveLength(1));
  expect(dashboard.running.map((item) => item.task.root)).toEqual(['/one', '/three']);
  const target = dashboard.attention[0];
  expect(target.task.root).toBe('/two');

  execution.answer(target.conversation.id, target.conversation.approvals[0].id, true);
  await runs[1];

  expect(dashboard.attention).toHaveLength(0);
  expect(dashboard.recent).toEqual([target]);
  expect(dashboard.running).toHaveLength(2);

  finishOtherRuns();
  await Promise.all(runs);
  expect(dashboard.recent).toHaveLength(3);
});
