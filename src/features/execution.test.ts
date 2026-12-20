import { it, expect, vi } from 'vitest';
import { newTask, newConversation } from './tasks.js';
import { Execution } from './execution.js';
import { AgentEventType, type Agent } from '../ports/agent.js';

const taskStartOptions = {
  type: 'create' as const,
  title: 'Demo',
  provider: 'claude' as const,
  root: '/repo',
  settings: { model: '', permission: 'default' as const },
  references: ['A-1'],
  draft: { text: 'Hello', attachments: [] },
};

it('isolates approvals, interrupts and drafts for simultaneous turns', async () => {
  const task = newTask(taskStartOptions);
  const firstConversation = task.conversations[0];
  const secondConversation = newConversation(taskStartOptions);
  task.conversations.push(secondConversation);
  const agent: Agent = {
    async *run(request) {
      expect(request.prompt).toContain('A-1');
      yield { type: AgentEventType.Session, id: request.id };
      if (await request.approve('command', 'test')) {
        yield { type: AgentEventType.Delta, text: 'o' };
        yield { type: AgentEventType.Delta, text: 'k' };
      }
    },
    dispose() {},
  };

  const execution = new Execution(
    { claude: agent, codex: agent },
    async () => {},
    () => {},
    async () => {},
  );

  const firstRun = execution.start(task, firstConversation);
  const secondRun = execution.start(task, secondConversation);

  await vi.waitFor(() => expect(secondConversation.status).toBe('waiting'));
  expect(execution.busy(task.root)).toBe(true);
  expect(() =>
    execution.answer(firstConversation.id, secondConversation.approvals[0].id, true),
  ).toThrow();
  execution.stop(firstConversation.id);
  execution.answer(secondConversation.id, secondConversation.approvals[0].id, true);

  await Promise.all([firstRun, secondRun]);

  expect(firstConversation.status).toBe('interrupted');
  expect(secondConversation.status).toBe('idle');
  expect(secondConversation.completedAt).toEqual(expect.any(Number));
  expect(firstConversation.completedAt).toBeUndefined();
  expect(secondConversation.entries.at(-1)?.text).toBe('ok');
  expect(execution.busy(task.root)).toBe(false);
});

it('coalesces adjacent deltas, separates tool output, and saves the session id', async () => {
  const task = newTask(taskStartOptions);
  const [conversation] = task.conversations;
  const sessionId = 'provider-session-42';
  const savedSessionIds: (string | undefined)[] = [];
  const agent: Agent = {
    async *run() {
      yield { type: AgentEventType.Session, id: sessionId };
      yield { type: AgentEventType.Delta, text: 'Hello ' };
      yield { type: AgentEventType.Delta, text: 'there' };
      yield { type: AgentEventType.Tool, title: 'Inspect files', text: 'Found 2 files' };
      yield { type: AgentEventType.Delta, text: 'Done.' };
    },
    dispose() {},
  };
  const execution = new Execution(
    { claude: agent, codex: agent },
    async (savedTask) => {
      savedSessionIds.push(savedTask.conversations[0].sessionId);
    },
    () => {},
    async () => {},
  );

  await execution.start(task, conversation);

  expect(conversation.completedAt).toEqual(expect.any(Number));
  expect(conversation.sessionId).toBe(sessionId);
  expect(savedSessionIds).toContain(sessionId);
  expect(conversation.entries.map((entry) => [entry.kind, entry.text])).toEqual([
    ['user', 'Hello'],
    ['assistant', 'Hello there'],
    ['tool', 'Found 2 files'],
    ['assistant', 'Done.'],
  ]);
  expect(AgentEventType.Session).toBe('session');
  expect(AgentEventType.Delta).toBe('delta');
  expect(AgentEventType.Tool).toBe('tool');
});

it('keeps failed prompt for retry', async () => {
  const task = newTask(taskStartOptions);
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
    async () => {},
  );
  const [conversation] = task.conversations;

  await execution.start(task, conversation);

  expect(conversation.status).toBe('failed');
  expect(conversation.completedAt).toBeUndefined();
  expect(conversation.draft.text).toBe('Hello');
});

it('uses the selected worktree and rechecks it before resuming a provider session', async () => {
  const git = { repositoryRoot: '/repo', branch: 'feature', base: 'main', worktree: '/linked' };
  const task = newTask({ ...taskStartOptions, git });
  const [conversation] = task.conversations;
  const directories: string[] = [];
  const agent: Agent = {
    async *run(request) {
      directories.push(request.root);
      yield { type: AgentEventType.Session, id: 'native-session' };
    },
    dispose() {},
  };
  const validate = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(Error('Wrong branch'));
  const execution = new Execution(
    { claude: agent, codex: agent },
    async () => {},
    () => {},
    validate,
  );

  await execution.start(task, conversation);
  conversation.draft = { text: 'Continue', attachments: [] };
  await execution.start(task, conversation);

  expect(validate).toHaveBeenCalledTimes(2);
  expect(directories).toEqual(['/linked']);
  expect(conversation.sessionId).toBe('native-session');
  expect(conversation.status).toBe('failed');
  expect(conversation.completedAt).toEqual(expect.any(Number));
  expect(conversation.draft.text).toBe('Continue');
  expect(conversation.entries.at(-1)?.text).toBe('Wrong branch');
});

it('keeps two other repositories active when one approval is cancelled', async () => {
  const tasks = ['/first', '/second', '/third'].map((root) =>
    newTask({ ...taskStartOptions, root }),
  );
  const notify = vi.fn();
  const agent: Agent = {
    async *run(request) {
      if (await request.approve('Write', request.root))
        yield { type: AgentEventType.Delta, text: 'done' };
    },
    dispose() {},
  };
  const execution = new Execution(
    { claude: agent, codex: agent },
    async () => {},
    () => {},
    async () => {},
    undefined,
    notify,
  );
  const runs = tasks.map((task) => execution.start(task, task.conversations[0]));
  await vi.waitFor(() => expect(notify).toHaveBeenCalledTimes(3));

  execution.stop(tasks[0].conversations[0].id);
  await runs[0];

  expect(tasks[0].conversations[0].status).toBe('interrupted');
  for (const task of tasks.slice(1)) {
    const conversation = task.conversations[0];
    expect(conversation.status).toBe('waiting');
    const approvalId = conversation.approvals[0].id;
    expect(notify).toHaveBeenCalledWith(task, conversation, approvalId);
    execution.answer(conversation.id, approvalId, true);
  }

  await Promise.all(runs);
  expect(tasks.slice(1).map((task) => task.conversations[0].status)).toEqual(['idle', 'idle']);
  expect(notify).toHaveBeenCalledTimes(3);
});
