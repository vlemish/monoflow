import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { readGitOptions, validateGitContext } from './gitContext.js';

const executeFile = promisify(execFile);
let workspace: string;

async function runGit(root: string, args: string[]): Promise<void> {
  await executeFile('git', args, { cwd: root });
}

async function createRepository(root: string): Promise<void> {
  await mkdir(root, { recursive: true });
  await runGit(root, ['init', '-b', 'main']);
  await runGit(root, ['config', 'user.name', 'Test User']);
  await runGit(root, ['config', 'user.email', 'test@example.invalid']);
  await writeFile(join(root, 'README.md'), 'test');
  await runGit(root, ['add', 'README.md']);
  await runGit(root, ['commit', '-m', 'initial']);
}

beforeEach(async () => {
  workspace = await mkdtemp(join(tmpdir(), 'monoflow-git-context-'));
});

afterEach(async () => {
  await rm(workspace, { recursive: true, force: true });
});

it('discovers local and remote base branches, including names with slashes', async () => {
  const repository = join(workspace, 'repository');
  await createRepository(repository);
  await runGit(repository, ['branch', 'feature/auth']);
  await runGit(repository, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
  await runGit(repository, [
    'symbolic-ref',
    'refs/remotes/origin/HEAD',
    'refs/remotes/origin/main',
  ]);

  const options = await readGitOptions(repository);

  expect(options.repositoryRoot).toBe(repository);
  expect(options.branches).toContain('feature/auth');
  expect(options.bases).toContain('origin/main');
  expect(options.defaultBase).toBe('origin/main');
  await expect(
    validateGitContext(repository, {
      repositoryRoot: repository,
      branch: 'feature/auth',
      base: 'main',
    }),
  ).rejects.toThrow('Inspection only');
});

it('reports the main checkout root when inspecting a linked worktree', async () => {
  const repository = join(workspace, 'repository');
  const linkedWorktree = join(workspace, 'linked-worktree');
  await createRepository(repository);
  await runGit(repository, ['worktree', 'add', '-b', 'feature/linked', linkedWorktree]);

  const options = await readGitOptions(linkedWorktree);

  expect(options.repositoryRoot).toBe(repository);
  expect(options.worktrees).toContainEqual({ path: linkedWorktree, branch: 'feature/linked' });
  await validateGitContext(linkedWorktree, {
    repositoryRoot: repository,
    branch: 'feature/linked',
    base: 'main',
    worktree: linkedWorktree,
  });
});

it('rejects repository and worktree mismatches', async () => {
  const repository = join(workspace, 'repository');
  await createRepository(repository);
  const options = await readGitOptions(repository);

  await expect(
    validateGitContext(repository, {
      repositoryRoot: join(workspace, 'other'),
      branch: 'main',
      base: 'main',
      worktree: repository,
    }),
  ).rejects.toThrow('repository has changed');
  await expect(
    validateGitContext(repository, {
      repositoryRoot: options.repositoryRoot,
      branch: 'main',
      base: 'main',
      worktree: join(workspace, 'missing'),
    }),
  ).rejects.toThrow('Worktree unavailable');
});

it('rejects folders outside Git repositories', async () => {
  const folder = join(workspace, 'plain-folder');
  await mkdir(folder);

  await expect(readGitOptions(folder)).rejects.toThrow();
});

it('blocks a saved task after switching branches, deleting its branch or losing its checkout', async () => {
  const repository = join(workspace, 'repository');
  const worktree = join(workspace, 'linked tree');
  await createRepository(repository);
  await runGit(repository, ['worktree', 'add', '-b', 'feature/auth', worktree]);
  const saved = { repositoryRoot: repository, worktree, branch: 'feature/auth', base: 'main' };

  await runGit(worktree, ['switch', '-c', 'payments']);
  await expect(validateGitContext(repository, saved)).rejects.toThrow('expects feature/auth');
  await runGit(repository, ['branch', '-d', 'feature/auth']);
  await expect(validateGitContext(repository, saved)).rejects.toThrow('Missing branch');

  await rm(worktree, { recursive: true });
  await expect(validateGitContext(repository, { ...saved, branch: 'payments' })).rejects.toThrow(
    'Worktree unavailable',
  );
});

it('rejects a different repository at a stale registered worktree path', async () => {
  const repository = join(workspace, 'repository');
  const worktree = join(workspace, 'linked');
  await createRepository(repository);
  await runGit(repository, ['worktree', 'add', '-b', 'feature', worktree]);
  await rm(worktree, { recursive: true });
  await createRepository(worktree);
  await runGit(worktree, ['switch', '-c', 'feature']);

  await expect(
    validateGitContext(repository, {
      repositoryRoot: repository,
      worktree,
      branch: 'feature',
      base: 'main',
    }),
  ).rejects.toThrow('Worktree unavailable');
});
