import type { GitContext } from '../domain/session.js';
import type { GitOptions } from './protocol.js';

function contextWarning(git: GitContext, options: GitOptions): string | undefined {
  if (options.error) return options.error;
  if (git.repositoryRoot !== options.repositoryRoot) return 'The repository has changed.';
  if (!git.branch) return 'Select a local branch.';
  if (!options.branches.includes(git.branch)) return 'Missing branch: ' + git.branch;
  if (git.worktree === undefined) return undefined;

  const checkout = options.worktrees.find(({ path }) => path === git.worktree);
  if (!checkout) return 'Worktree unavailable or detached: ' + git.worktree;
  if (checkout.branch !== git.branch)
    return 'Worktree is on ' + checkout.branch + '. This task expects ' + git.branch + '.';

  return undefined;
}

export function selectionWarning(git: GitContext, options: GitOptions) {
  const warning = contextWarning(git, options);
  if (warning) return warning;
  if (!options.bases.includes(git.base)) return 'Choose an available comparison base.';
  return undefined;
}

export function gitWarning(git: GitContext, options: GitOptions) {
  const warning = contextWarning(git, options);
  if (warning) return warning;
  if (!git.worktree) return 'Inspection only. Select a worktree to run a conversation.';
  return undefined;
}
