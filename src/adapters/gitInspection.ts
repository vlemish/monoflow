import type { GitContext } from '../domain/session.js';
import type { ChangeFile, TaskChanges } from '../domain/gitChanges.js';
import { readGitOptions } from './gitContext.js';

import { git, diffFiles, localChanges } from './gitFiles.js';

export async function commitFiles(root: string, commit: string): Promise<ChangeFile[]> {
  const [id, parent] = (
    await git(root, 'rev-list', '--parents', '-n', '1', '--end-of-options', commit, '--')
  )
    .trim()
    .split(' ');
  if (parent) return diffFiles(root, parent, id);

  const paths = await git(root, 'ls-tree', '-rz', '--name-only', id);
  return paths
    .split('\0')
    .filter(Boolean)
    .map((path) => ({ path, status: 'added', before: '', after: id }));
}

async function outgoing(root: string, branch: string, head: string) {
  const upstream = (
    await git(
      root,
      'rev-parse',
      '--verify',
      '--quiet',
      '--end-of-options',
      branch + '@{upstream}',
    ).catch((error) => {
      if (error.code === 128 || error.code === 1) return '';
      throw error;
    })
  ).trim();
  if (!upstream) return undefined;
  const output = await git(root, 'log', '--format=%H%x00%s', upstream + '..' + head, '--');
  return output
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [id, subject] = line.split('\0');
      return { id, subject };
    });
}

export async function inspectGitTask(context: GitContext): Promise<TaskChanges> {
  const { repositoryRoot: root, branch, base, worktree } = context;
  const options = await readGitOptions(root, worktree);
  if (options.repositoryRoot !== root || !options.branches.includes(branch))
    throw Error('Missing task branch: ' + branch);
  if (!options.bases.includes(base)) throw Error('Missing comparison base: ' + base);
  const baseRef = (options.branches.includes(base) ? 'refs/heads/' : 'refs/remotes/') + base;
  const head = (await git(root, 'rev-parse', '--verify', 'refs/heads/' + branch)).trim();
  const mergeBase = (await git(root, 'merge-base', baseRef, head)).trim();
  const matching =
    worktree && options.worktrees.some((item) => item.path === worktree && item.branch === branch);
  const commits = await outgoing(root, branch, head);
  const files = matching
    ? await localChanges(worktree, head, mergeBase)
    : { uncommitted: [], all: await diffFiles(root, mergeBase, head) };
  return {
    branch,
    base,
    worktree: matching ? worktree : undefined,
    ...files,
    commits: commits ?? [],
    upstreamMissing: !commits,
    warning:
      worktree && !matching
        ? 'Worktree unavailable or on another branch. Showing committed changes only.'
        : undefined,
  };
}
