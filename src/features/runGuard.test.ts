import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_REPOSITORY } from '../domain/session.constants.js';
import type { Conversation, Task } from '../domain/session.js';
import { createRunGuard } from './runGuard.js';

const temporaryDirectories: string[] = [];

async function makeDirectory() {
  const directory = await mkdtemp(join(tmpdir(), 'monoflow-run-'));
  temporaryDirectories.push(directory);
  return realpath(directory);
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

function createTask(id: string, root: string, title = id): Task {
  return {
    id,
    root,
    title,
    references: [],
    updated: 0,
    conversations: [],
  };
}

function createConversation(id: string, title = id): Conversation {
  return {
    id,
    title,
    provider: 'codex',
    settings: { model: '', permission: 'default' },
    draft: { text: 'run', attachments: [] },
    status: 'idle',
    entries: [],
    approvals: [],
  };
}

describe('createRunGuard', () => {
  it('confirms overlapping runs in the same real directory and reserves until completion', async () => {
    const directory = await makeDirectory();
    let finishFirst!: () => void;
    const onSharedRun = vi.fn();
    const confirmConflict = vi.fn(async () => true);
    const guard = createRunGuard({
      prepareDirectory: async () => directory,
      confirmConflict,
      onSharedRun,
    });
    const first = guard.start(
      createTask('first', directory, 'First task'),
      createConversation('one', 'First chat'),
      () =>
        new Promise<void>((resolve) => {
          finishFirst = resolve;
        }),
    );

    await vi.waitFor(() => expect(finishFirst).toBeDefined());
    const second = await guard.start(
      createTask('second', directory, 'Second task'),
      createConversation('two', 'Second chat'),
      async () => {},
    );

    expect(confirmConflict).toHaveBeenCalledWith({
      path: directory,
      conflictingTaskTitle: 'First task',
      conflictingConversationTitle: 'First chat',
    });
    expect(second).toBe(true);
    expect(onSharedRun).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining({ id: 'second' }),
      expect.objectContaining({ id: 'first' }),
    ]);
    await guard.start(createTask('third', directory), createConversation('third'), async () => {});
    expect(confirmConflict).toHaveBeenCalledTimes(2);
    finishFirst();
    await first;
  });

  it('does not prompt for distinct real directories and resolves repository-free tasks per task', async () => {
    const firstDirectory = await makeDirectory();
    const secondDirectory = await makeDirectory();
    const prepareDirectory = vi.fn(async (taskId: string) =>
      taskId === 'a' ? firstDirectory : secondDirectory,
    );
    const confirmConflict = vi.fn(async () => false);
    const guard = createRunGuard({ prepareDirectory, confirmConflict });

    let finishFirst!: () => void;
    const first = guard.start(
      createTask('a', NO_REPOSITORY),
      createConversation('a'),
      () =>
        new Promise<void>((resolve) => {
          finishFirst = resolve;
        }),
    );
    await vi.waitFor(() => expect(finishFirst).toBeDefined());
    await guard.start(createTask('b', NO_REPOSITORY), createConversation('b'), async () => {});

    finishFirst();
    await first;
    expect(prepareDirectory).toHaveBeenCalledWith('a');
    expect(prepareDirectory).toHaveBeenCalledWith('b');
    expect(confirmConflict).not.toHaveBeenCalled();
  });

  it('uses the selected worktree, even when tasks share a repository root', async () => {
    const root = await makeDirectory();
    const linked = await makeDirectory();
    const task = createTask('task', root);
    task.git = { repositoryRoot: root, worktree: linked, branch: 'feature', base: 'main' };
    const confirmConflict = vi.fn(async () => false);
    const guard = createRunGuard({ prepareDirectory: async () => root, confirmConflict });
    let finishFirst!: () => void;
    const first = guard.start(
      task,
      createConversation('first'),
      () =>
        new Promise<void>((resolve) => {
          finishFirst = resolve;
        }),
    );
    await vi.waitFor(() => expect(finishFirst).toBeDefined());

    expect(
      await guard.start(createTask('main', root), createConversation('other'), async () => {}),
    ).toBe(true);
    expect(confirmConflict).not.toHaveBeenCalled();
    expect(await guard.start(task, createConversation('second'), async () => {})).toBe(false);
    expect(await guard.start(task, createConversation('third'), async () => {})).toBe(false);
    expect(confirmConflict).toHaveBeenCalledTimes(2);
    finishFirst();
    await first;
  });

  it('warns once for simultaneous starts and releases the directory after completion', async () => {
    const directory = await makeDirectory();
    const task = createTask('shared', directory);
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const execute = vi.fn(() => pending);
    const confirmConflict = vi.fn(async () => false);
    const guard = createRunGuard({ prepareDirectory: async () => directory, confirmConflict });

    const runs = ['first', 'second'].map((id) =>
      guard.start(task, createConversation(id), execute),
    );
    await vi.waitFor(() => expect(confirmConflict).toHaveBeenCalledOnce());
    finish();

    expect((await Promise.all(runs)).sort()).toEqual([false, true]);
    expect(execute).toHaveBeenCalledOnce();
    expect(await guard.start(task, createConversation('third'), execute)).toBe(true);
    expect(confirmConflict).toHaveBeenCalledOnce();
  });
});
