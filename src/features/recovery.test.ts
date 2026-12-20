import { expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Agent } from '../ports/agent.js';
import { prepareTaskDirectory } from '../adapters/taskDirectory.js';
import { NO_REPOSITORY } from '../domain/session.constants.js';
import { catalog } from '../adapters/catalog.js';
import { Execution } from './execution.js';
import { newConversation, newTask, recover } from './tasks.js';

function createTask(provider: 'claude' | 'codex' = 'claude') {
  return newTask({
    type: 'create',
    provider,
    title: '',
    references: [],
    root: '.',
    settings: { model: '', permission: 'default' },
    draft: { text: 'Check', attachments: [] },
  });
}

function createExecution(
  agent: Agent,
  save: (task: ReturnType<typeof createTask>) => Promise<void>,
) {
  return new Execution(
    { claude: agent, codex: agent },
    save,
    () => {},
    async () => {},
  );
}

it.each([false, true])(
  'reopens history and drafts on explicit resume (repositoryFree=%s)',
  async (repositoryFree) => {
    const folder = mkdtempSync(join(tmpdir(), 'mono-recovery-'));
    const databasePath = join(folder, 'sessions.db');
    let database = catalog(databasePath);
    const taskInput = {
      type: 'create' as const,
      provider: 'codex' as const,
      title: 'Issue',
      references: ['RFC-4'],
      root: repositoryFree ? NO_REPOSITORY : folder,
      settings: { model: '', permission: 'default' as const },
      draft: { text: 'Start', attachments: [] },
    };
    const directories: string[] = [];
    const runSessionIds: string[] = [];
    const agent: Agent = {
      async *run(request) {
        directories.push(request.root);
        expect(request.repositoryFree).toBe(repositoryFree);
        runSessionIds.push(request.sessionId ?? 'new');
        yield { type: 'session', id: request.sessionId ?? 'native-id' };
        yield { type: 'delta', text: 'Done' };
      },
      dispose() {},
    };
    const createRunner = () =>
      new Execution(
        { codex: agent, claude: agent },
        async (task) => database.save(task),
        () => {},
        async () => {},
        (taskId) => prepareTaskDirectory(folder, taskId),
      );

    try {
      const originalRunner = createRunner();
      const originalTask = newTask(taskInput);
      const originalConversation = originalTask.conversations[0];
      await originalRunner.start(originalTask, originalConversation);

      originalConversation.draft = {
        text: 'Continue',
        attachments: [{ path: 'client.ts', line: 7, text: 'fragment' }],
      };
      const waitingConversation = newConversation({ ...taskInput, provider: 'claude' });
      waitingConversation.status = 'waiting';
      waitingConversation.approvals = [{ id: 'expired', title: 'Permission', detail: 'edit' }];
      originalTask.conversations.push(waitingConversation);
      database.save(originalTask);

      originalRunner.dispose();
      database.close();
      database = catalog(databasePath);

      const restoredTask = recover(database.list([taskInput.root])[0]);
      const [restoredConversation, restoredWaitingConversation] = restoredTask.conversations;
      expect(restoredConversation.entries).toEqual(originalConversation.entries);
      expect(restoredConversation.draft).toEqual(originalConversation.draft);
      expect(restoredWaitingConversation).toMatchObject({
        draft: waitingConversation.draft,
        status: 'interrupted',
        approvals: [],
      });
      expect(runSessionIds).toEqual(['new']);

      const restoredRunner = createRunner();
      expect(() =>
        restoredRunner.answer(restoredWaitingConversation.id, 'expired', true),
      ).toThrow();
      await restoredRunner.start(restoredTask, restoredConversation);
      expect(runSessionIds).toEqual(['new', 'native-id']);
      const expectedDirectory = repositoryFree
        ? await prepareTaskDirectory(folder, originalTask.id)
        : folder;
      expect(directories).toEqual([expectedDirectory, expectedDirectory]);
      expect(restoredConversation.entries).toHaveLength(4);
      expect(restoredWaitingConversation.entries).toEqual([]);
      restoredRunner.dispose();
    } finally {
      database.close();
      rmSync(folder, { recursive: true, force: true });
    }
  },
);

it('checkpoints partial output and denies outstanding decisions on shutdown', async () => {
  const task = createTask();
  const [conversation] = task.conversations;
  let approvalGranted = true;
  const agent: Agent = {
    async *run(request) {
      yield { type: 'delta', text: 'Partial' };
      approvalGranted = await request.approve('run', 'test');
    },
    dispose() {},
  };
  const savedTasks: string[] = [];
  const runner = createExecution(agent, async (savedTask) => {
    savedTasks.push(JSON.stringify(savedTask));
  });

  const run = runner.start(task, conversation);
  await vi.waitFor(() => expect(conversation.status).toBe('waiting'));
  await runner.dispose();
  await run;

  expect(approvalGranted).toBe(false);
  const lastSavedTask = savedTasks.at(-1)!;
  expect(JSON.parse(lastSavedTask).conversations[0]).toMatchObject({
    status: 'interrupted',
    approvals: [],
  });
  expect(lastSavedTask).toContain('Partial');
});

it('shows a next step when the account rejects the provider default', async () => {
  const task = createTask('codex');
  const [conversation] = task.conversations;
  const agent: Agent = {
    run() {
      throw Error(JSON.stringify({ error: { message: 'The selected model is not supported' } }));
    },
    dispose() {},
  };
  const runner = createExecution(agent, async () => {});

  await runner.start(task, conversation);

  expect(conversation.entries.at(-1)?.text).toContain('Choose a supported model');
  expect(conversation.settings.model).toBe('');
  expect(conversation.draft.text).toBe('Check');
});
