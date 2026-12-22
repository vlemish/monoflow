import { captureBaseline } from './gitBaseline.js';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { commitFiles, inspectGitTask } from './gitInspection.js';
import type { GitContext } from '../domain/session.js';

import { diffContents } from '../presentation/taskDiff.js';

vi.mock('vscode', () => ({}));

const executeFile = promisify(execFile);
let workspace: string;

async function git(root: string, args: string[]): Promise<string> {
  const { stdout } = await executeFile('git', args, { cwd: root });
  return stdout.trim();
}

async function createRepository(root: string): Promise<void> {
  await executeFile('git', ['init', '-b', 'main', root]);
  await git(root, ['config', 'user.name', 'Test User']);
  await git(root, ['config', 'user.email', 'test@example.invalid']);
  await writeFile(join(root, 'base.txt'), 'base\n');
  await git(root, ['add', '.']);
  await git(root, ['commit', '-m', 'initial']);
}

function context(repositoryRoot: string, worktree: string | undefined, branch: string): GitContext {
  return { repositoryRoot, worktree, branch, base: 'main' };
}

beforeEach(async () => {
  workspace = await mkdtemp(join(tmpdir(), 'monoflow-git-inspection-'));
});

afterEach(async () => {
  await rm(workspace, { recursive: true, force: true });
});

it('inspects linked worktree staged, unstaged, untracked, rename and deletion changes without modifying Git state', async () => {
  const repository = join(workspace, 'repository');
  const worktree = join(workspace, 'linked worktree');
  await createRepository(repository);
  await writeFile(join(repository, 'rename-before.txt'), 'rename contents\n');
  await writeFile(join(repository, 'delete.txt'), 'delete contents\n');
  await git(repository, ['add', '.']);
  await git(repository, ['commit', '-m', 'files for working changes']);
  await git(repository, ['worktree', 'add', '-b', 'feature/changes', worktree]);

  await writeFile(join(worktree, 'staged.txt'), 'staged\n');
  await git(worktree, ['add', 'staged.txt']);
  await writeFile(join(worktree, 'base.txt'), 'modified\n');
  await writeFile(join(worktree, 'untracked.txt'), 'untracked\n');
  await git(worktree, ['mv', 'rename-before.txt', 'rename-after.txt']);
  await git(worktree, ['rm', 'delete.txt']);
  const indexPath = await git(worktree, [
    'rev-parse',
    '--path-format=absolute',
    '--git-path',
    'index',
  ]);
  const indexBefore = await readFile(indexPath);
  const result = await inspectGitTask(context(repository, worktree, 'feature/changes'));

  expect(result.uncommitted.map(({ path, status, layer }) => ({ path, status, layer }))).toEqual(
    expect.arrayContaining([
      { path: 'staged.txt', status: 'added', layer: 'staged' },
      { path: 'base.txt', status: 'modified', layer: 'unstaged' },
      { path: 'untracked.txt', status: 'added', layer: 'untracked' },
      { path: 'rename-after.txt', status: 'renamed', layer: 'staged' },
      { path: 'delete.txt', status: 'deleted', layer: 'staged' },
    ]),
  );
  const saved = context(repository, worktree, 'feature/changes');
  const pairs = await Promise.all(
    result.uncommitted.map(async (file) => [file.path, await diffContents(saved, file)]),
  );
  expect(Object.fromEntries(pairs)).toEqual({
    'staged.txt': ['', 'staged\n'],
    'base.txt': ['base\n', 'modified\n'],
    'untracked.txt': ['', 'untracked\n'],
    'delete.txt': ['delete contents\n', ''],
    'rename-after.txt': ['rename contents\n', 'rename contents\n'],
  });
  expect(result.all).toHaveLength(5);
  expect(await readFile(join(worktree, 'base.txt'), 'utf8')).toBe('modified\n');
  expect(await git(worktree, ['branch', '--show-current'])).toBe('feature/changes');
  expect(await readFile(indexPath)).toEqual(indexBefore);
});

it('uses committed changes when the task worktree is unavailable', async () => {
  const repository = join(workspace, 'repository');
  await createRepository(repository);
  await git(repository, ['switch', '-c', 'feature/committed']);
  await writeFile(join(repository, 'committed.txt'), 'committed\n');
  await git(repository, ['add', '.']);
  await git(repository, ['commit', '-m', 'committed change']);

  const id = await git(repository, ['rev-parse', 'HEAD']);
  await git(repository, ['switch', 'main']);
  await writeFile(join(repository, 'base.txt'), 'unrelated edit');
  const result = await inspectGitTask(context(repository, undefined, 'feature/committed'));

  expect(result.uncommitted).toEqual([]);
  expect(result.commits).toEqual([]);
  expect(await git(repository, ['branch', '--show-current'])).toBe('main');
  expect(await readFile(join(repository, 'base.txt'), 'utf8')).toBe('unrelated edit');
  expect(result.all.map((file) => file.path)).toContain('committed.txt');
  expect(await commitFiles(repository, id)).toEqual(
    expect.arrayContaining([expect.objectContaining({ path: 'committed.txt', status: 'added' })]),
  );
});

it('reports a missing upstream and includes local commits', async () => {
  const repository = join(workspace, 'repository');
  await createRepository(repository);
  await git(repository, ['switch', '-c', 'feature/no-upstream']);
  await writeFile(join(repository, 'change.txt'), 'change\n');
  await git(repository, ['add', '.']);
  await git(repository, ['commit', '-m', 'local commit']);

  const result = await inspectGitTask(context(repository, repository, 'feature/no-upstream'));

  expect(result.upstreamMissing).toBe(true);
  expect(result.commits).toEqual([]);
  expect(result.all.map(({ path }) => path)).toContain('change.txt');
});

it('includes commits after commit and push until the integration branch receives them', async () => {
  const repository = join(workspace, 'repository');
  const origin = join(workspace, 'origin.git');
  await createRepository(repository);
  await executeFile('git', ['init', '--bare', origin]);
  await git(repository, ['remote', 'add', 'origin', origin]);
  await git(repository, ['push', '-u', 'origin', 'main']);
  await git(repository, ['switch', '-c', 'feature/pushed']);
  await git(repository, ['push', '-u', 'origin', 'feature/pushed']);
  await writeFile(join(repository, 'feature.txt'), 'feature\n');
  await git(repository, ['add', '.']);
  await git(repository, ['commit', '-m', 'feature commit']);

  const result = await inspectGitTask(context(repository, repository, 'feature/pushed'));

  expect(result.uncommitted).toEqual([]);
  expect(await commitFiles(repository, result.commits[0].id)).toMatchObject([
    { path: 'feature.txt', status: 'added' },
  ]);
  expect(result.commits.map(({ subject }) => subject)).toContain('feature commit');
  expect(result.all.map(({ path }) => path)).toContain('feature.txt');

  await git(repository, ['push', 'origin', 'feature/pushed']);
  const pushed = await inspectGitTask(context(repository, repository, 'feature/pushed'));
  expect(pushed.commits).toEqual([]);
  expect(pushed.all.map(({ path }) => path)).toContain('feature.txt');

  await git(repository, ['switch', 'main']);
  await git(repository, ['merge', '--no-ff', 'feature/pushed']);
  const integrated = await inspectGitTask(context(repository, undefined, 'feature/pushed'));
  expect(integrated.all).toEqual([]);
});

it('compares staged, unstaged, cumulative and committed versions of the same file independently', async () => {
  const root = join(workspace, 'repo');
  await createRepository(root);
  await git(root, ['switch', '-c', 'topic']);
  const saved = context(root, root, 'topic');
  const path = join(root, 'base.txt');
  await writeFile(path, 'first');
  await git(root, ['commit', '-am', 'first']);
  const id = await git(root, ['rev-parse', 'HEAD']);
  await writeFile(path, 'staged');
  await git(root, ['add', '.']);
  await writeFile(path, 'last');

  const result = await inspectGitTask(saved);
  expect(await diffContents(saved, (await commitFiles(root, id))[0])).toEqual(['base\n', 'first']);
  expect(await diffContents(saved, result.uncommitted[0])).toEqual(['first', 'staged']);
  expect(await diffContents(saved, result.uncommitted[1])).toEqual(['staged', 'last']);
  expect(await diffContents(saved, result.all[0])).toEqual(['base\n', 'last']);

  await writeFile(path, 'base\n');
  expect((await inspectGitTask(saved)).all).toEqual([]);
  await git(root, ['commit', '-am', 'restore']);
  expect((await inspectGitTask(saved)).uncommitted).toEqual([]);
  await git(root, ['switch', 'main']);
  await writeFile(path, 'unrelated');
  const stale = await inspectGitTask(saved);
  expect(stale.warning).toBeTruthy();
  expect(stale.uncommitted).toEqual([]);
  expect(stale.all).toEqual([]);
});

it('keeps local and committed edits inspectable with conservative attribution', async () => {
  const root = join(workspace, 'repository');
  await createRepository(root);
  await git(root, ['switch', '-c', 'topic']);
  const saved = context(root, root, 'topic');
  await writeFile(join(root, 'old.txt'), 'before task');
  await git(root, ['add', '.']);
  await git(root, ['commit', '-m', 'existing commit']);
  const inspection = await captureBaseline({ ...saved, worktree: undefined });
  expect(inspection?.files).toEqual([]);
  await writeFile(join(root, 'base.txt'), 'staged');
  await git(root, ['add', '.']);
  await writeFile(join(root, 'base.txt'), 'unstaged');
  await writeFile(join(root, 'draft.txt'), 'existing draft');
  const baseline = await captureBaseline(saved);
  expect(baseline?.files).toHaveLength(3);
  if (!baseline) throw Error('Missing baseline');

  await writeFile(join(root, 'new.txt'), 'new');
  const files = await inspectGitTask(saved, baseline);
  expect(
    files.uncommitted.filter((file) => file.path === 'base.txt').map((file) => file.attribution),
  ).toEqual(['Pre-existing', 'Pre-existing']);
  expect(Object.fromEntries(files.all.map((file) => [file.path, file.attribution]))).toEqual({
    'old.txt': 'Pre-existing',
    'base.txt': 'Pre-existing',
    'draft.txt': 'Pre-existing',
    'new.txt': 'During task',
  });
  const legacy = await inspectGitTask(saved);
  expect(legacy.all).toEqual(files.all.map((file) => ({ ...file, attribution: 'Unknown' })));

  await writeFile(join(root, 'base.txt'), 'more changes');
  const mixed = await inspectGitTask(saved, baseline);
  expect(mixed.all.find((file) => file.path === 'base.txt')?.attribution).toBe('Mixed');
  const shared = await inspectGitTask(saved, { ...baseline, shared: true });
  expect(shared.all.find((file) => file.path === 'base.txt')?.attribution).toBe('Uncertain');

  await git(root, ['add', '.']);
  await git(root, ['commit', '-m', 'after start']);
  const committed = await inspectGitTask({ ...saved, worktree: undefined }, baseline);
  expect(new Map(committed.all.map((file) => [file.path, file.attribution]))).toEqual(
    new Map(mixed.all.map((file) => [file.path, file.attribution])),
  );
  const commit = await commitFiles(root, 'HEAD', baseline);
  expect(commit.find((file) => file.path === 'draft.txt')?.attribution).toBe('Pre-existing');
  expect((await commitFiles(root, baseline.head, baseline))[0].attribution).toBe('Pre-existing');
});
