import { it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { catalog } from '../adapters/catalog.js';
import { newConversation, newTask, recover, updateTask } from './tasks.js';
import { checkSelection, withGitContext } from './taskGit.js';
import { fake } from '../adapters/fake.js';

const input = {
  type: 'create',
  provider: 'claude',
  settings: { model: '', permission: 'default' },
  root: '/repo',
  references: [' A ', 'A', 'https://example.org'],
  draft: { text: 'Fix', attachments: [] },
  title: '',
} as const;

const createTestTask = () =>
  newTask({ ...input, references: [...input.references], draft: { text: 'Fix', attachments: [] } });

it('keeps conversations and references independent', async () => {
  const task = createTestTask();
  task.conversations.push(
    newConversation({
      type: 'add',
      taskId: task.id,
      provider: 'codex',
      settings: input.settings,
      draft: { text: 'Review', attachments: [] },
    }),
  );

  const [initialConversation, reviewConversation] = task.conversations;
  expect(initialConversation.id).not.toBe(reviewConversation.id);
  expect(task.references).toEqual(['A', 'https://example.org']);

  const events = [];
  for await (const event of fake.run({
    id: reviewConversation.id,
    root: task.root,
    settings: reviewConversation.settings,
    prompt: reviewConversation.draft.text,
    signal: new AbortController().signal,
    approve: async () => false,
  }))
    events.push(event);

  expect(events.at(-1)).toEqual({ type: 'delta', text: 'Review' });
  expect(initialConversation.draft.text).toBe('Fix');
});

it('persists drafts, scopes roots, invalidates approvals and rejects stale saves', () => {
  const directory = mkdtempSync(join(tmpdir(), 'monoflow-'));
  const path = join(directory, 'tasks.db');
  const originalCatalog = catalog(path);
  const secondCatalog = catalog(path);

  try {
    const task = createTestTask();
    const [conversation] = task.conversations;
    conversation.completedAt = 12345;
    conversation.settings.effort = 'medium';
    conversation.status = 'waiting';
    conversation.approvals.push({ id: '1', title: 'edit', detail: 'file' });

    originalCatalog.save(task);

    expect(secondCatalog.list(['/else'])).toEqual([]);

    const restoredTask = recover(secondCatalog.list(['/repo'])[0]);

    expect(restoredTask.conversations[0]).toMatchObject({
      status: 'interrupted',
      completedAt: 12345,
      settings: { effort: 'medium' },
      approvals: [],
      draft: conversation.draft,
    });

    originalCatalog.save(task);
    expect(() => secondCatalog.save(restoredTask)).toThrow(/another window/);
  } finally {
    originalCatalog.close();
    secondCatalog.close();
    rmSync(directory, { recursive: true });
  }
});

it('roundtrips task lifecycle while preserving conversation history and drafts', () => {
  const directory = mkdtempSync(join(tmpdir(), 'monoflow-'));
  const path = join(directory, 'tasks.db');
  const taskCatalog = catalog(path);

  try {
    const task = createTestTask();
    task.conversations[0].entries.push({ kind: 'user', text: 'Fix', turn: 'turn-1' });
    task.conversations[0].sessionId = 'session-1';
    task.conversations[0].draft.text = 'next prompt';
    const secondConversation = newConversation({
      type: 'add',
      taskId: task.id,
      provider: 'codex',
      settings: input.settings,
      draft: { text: 'Review', attachments: [] },
    });
    secondConversation.sessionId = 'session-2';
    secondConversation.entries.push({ kind: 'assistant', text: 'Reviewed', turn: 'turn-2' });
    task.conversations.push(secondConversation);

    const renamed = updateTask(task, { type: 'rename', title: '  Release  ' });
    expect(renamed.title).toBe('Release');
    expect(renamed).not.toBe(task);
    expect(renamed.conversations).toBe(task.conversations);
    expect(renamed.conversations[0]).toBe(task.conversations[0]);
    expect(() => updateTask(task, { type: 'rename', title: '  ' })).toThrow(/task name/);

    taskCatalog.save(task);
    expect(taskCatalog.list(['/repo'])[0]).toEqual(task);
    taskCatalog.save(updateTask(renamed, { type: 'archive' }));
    const archived = taskCatalog.list(['/repo'])[0];
    expect(archived.archived).toBe(true);
    expect(archived.title).toBe('Release');
    expect(archived.conversations).toEqual(task.conversations);
    const restored = updateTask(archived, { type: 'restore' });
    expect(restored.archived).toBe(false);
    taskCatalog.save(restored);
    expect(taskCatalog.list(['/repo'])[0].conversations).toEqual(task.conversations);
  } finally {
    taskCatalog.close();
    rmSync(directory, { recursive: true });
  }
});

it('uses the initial prompt as the generated task name', () => {
  const values = {
    ...input,
    references: [],
    draft: { text: 'Fix login\nDetails', attachments: [] },
  };
  expect(newTask({ ...values, title: '   ' }).title).toBe('Fix login');
  expect(newTask({ ...values, title: '  Custom  ' })).toMatchObject({
    title: 'Custom',
    root: input.root,
  });
});

it('blocks archiving tasks with active conversations', () => {
  const task = createTestTask();
  task.conversations[0].status = 'running';
  expect(() => updateTask(task, { type: 'archive' })).toThrow(/active conversations/);
  task.conversations[0].status = 'waiting';
  expect(() => updateTask(task, { type: 'archive' })).toThrow(/active conversations/);
});

it('keeps an inspection draft and Git association indexed by the main repository across reloads', () => {
  const database = catalog(':memory:');
  const git = { repositoryRoot: '/main', branch: 'feature/auth', base: 'origin/main' };
  const task = newTask({
    ...input,
    root: '/linked',
    references: [],
    draft: { text: 'Fix', attachments: [] },
    git,
  });
  task.gitBaseline = { head: 'abc', capturedAt: 1, files: [], shared: true };
  try {
    database.save(task);
    const [restored] = database.list(['/main']);
    expect(restored.gitBaseline).toEqual(task.gitBaseline);
    expect(withGitContext(restored, { ...git, base: 'other' }).gitBaseline).toEqual(
      task.gitBaseline,
    );
    expect(withGitContext(restored, { ...git, branch: 'other' }).gitBaseline).toBeUndefined();
    expect(withGitContext(restored, { ...git, worktree: '/main' }).gitBaseline).toBeUndefined();

    expect(restored.git).toEqual(git);
    expect(restored.root).toBe('/linked');
    expect(restored.conversations[0].draft.text).toBe('Fix');
    expect(restored.conversations[0].entries).toEqual([]);
  } finally {
    database.close();
  }
});

it('allows inspection without a checkout and guards reassignment during a turn', () => {
  const task = createTestTask();
  const git = { repositoryRoot: task.root, branch: 'topic', base: 'main' };
  const options = {
    root: task.root,
    repositoryRoot: task.root,
    branches: ['topic', 'main'],
    bases: ['main'],
    worktrees: [{ path: task.root, branch: 'main' }],
  };

  checkSelection(git, options);
  const inspection = withGitContext(task, git);
  expect(inspection.git).toEqual(git);
  expect(() => checkSelection({ ...git, worktree: task.root }, options)).toThrow('expects topic');
  expect(() => checkSelection({ ...git, base: 'missing' }, options)).toThrow('comparison base');

  inspection.conversations[0].status = 'waiting';
  expect(() => withGitContext(inspection, { ...git, branch: 'main', worktree: task.root })).toThrow(
    'Stop active',
  );
});
