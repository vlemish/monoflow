import type { GitContext, Task } from '../domain/session.js';
import type { GitOptions } from '../shared/protocol.js';
import { selectionWarning } from '../shared/gitWarning.js';

export function checkSelection(git: GitContext, options: GitOptions) {
  const warning = selectionWarning(git, options);
  if (warning) throw Error(warning);
}

export function withGitContext(task: Task, git: GitContext): Task {
  if (task.archived) throw Error('Restore this task before changing its Git context.');
  const busy = task.conversations.some(
    ({ status }) => status === 'running' || status === 'waiting',
  );
  if (busy) throw Error('Stop active conversations before changing the Git context.');

  return { ...task, git, gitBaseline: sameCheckout(task, git) ? task.gitBaseline : undefined };
}

export function sameCheckout(task: Task, git: GitContext) {
  return (
    task.git?.repositoryRoot === git.repositoryRoot &&
    task.git.branch === git.branch &&
    task.git.worktree === git.worktree
  );
}
