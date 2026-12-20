import { realpath } from 'node:fs/promises';
import { NO_REPOSITORY } from '../domain/session.constants.js';
import type { Conversation, Task } from '../domain/session.js';

export interface RunConflict {
  path: string;
  conflictingTaskTitle: string;
  conflictingConversationTitle: string;
}

export interface RunGuardOptions {
  prepareDirectory: (taskId: string) => Promise<string>;
  confirmConflict: (conflict: RunConflict) => Promise<boolean>;
}

interface ActiveRun {
  path: string;
  task: Task;
  conversation: Conversation;
}

export function createRunGuard(options: RunGuardOptions) {
  const active = new Set<ActiveRun>();

  async function start(task: Task, conversation: Conversation, execute: () => Promise<void>) {
    const directory =
      task.root === NO_REPOSITORY
        ? await options.prepareDirectory(task.id)
        : (task.git?.worktree ?? task.root);
    const path = await realpath(directory);
    const conflict = [...active].find((run) => run.path === path);

    if (conflict) {
      const confirmed = await options.confirmConflict({
        path,
        conflictingTaskTitle: conflict.task.title,
        conflictingConversationTitle: conflict.conversation.title,
      });
      if (!confirmed) return false;
    }

    const run = { path, task, conversation };
    active.add(run);
    try {
      await execute();
      return true;
    } finally {
      active.delete(run);
    }
  }

  return { start };
}
