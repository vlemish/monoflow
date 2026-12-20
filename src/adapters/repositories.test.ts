import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { discoverWorkspaceRepositories } from './repositories.js';

const executeFile = promisify(execFile);

async function discoverRepositories(folders: string[]) {
  return (await discoverWorkspaceRepositories(folders)).map(({ root }) => root);
}

let workspace: string;

beforeEach(async () => {
  workspace = await mkdtemp(join(tmpdir(), 'monoflow-discovery-'));
});

afterEach(async () => {
  await rm(workspace, { recursive: true, force: true });
});

it('finds grouped repositories and worktrees once, without entering repositories or dependencies', async () => {
  const projects = join(workspace, 'projects');
  const repository = join(projects, 'api');
  const worktree = join(projects, 'team', 'web');

  await mkdir(join(repository, '.git'), { recursive: true });
  await mkdir(join(repository, 'vendor', '.git'), { recursive: true });
  await mkdir(join(projects, 'node_modules', 'example', '.git'), { recursive: true });
  await mkdir(worktree, { recursive: true });
  await writeFile(join(worktree, '.git'), 'gitdir: /worktrees/web');
  await symlink(workspace, join(projects, 'cycle'), 'junction');

  expect(await discoverRepositories([projects, repository])).toEqual([repository, worktree]);
  expect(await discoverRepositories([repository])).toEqual([repository]);
});

it('keeps folders without repositories available and supports an empty workspace', async () => {
  expect(await discoverRepositories([workspace])).toEqual([workspace]);
  expect(await discoverRepositories([])).toEqual([]);
});

it('reports the shared main repository root for actual linked worktrees', async () => {
  const repository = join(workspace, 'repository');
  const worktree = join(workspace, 'linked-worktree');
  await mkdir(repository);
  await executeFile('git', ['init', repository]);
  await executeFile('git', [
    '-C',
    repository,
    'worktree',
    'add',
    '--orphan',
    '-b',
    'linked',
    worktree,
  ]);

  expect(await discoverWorkspaceRepositories([workspace])).toEqual([
    { root: worktree, repositoryRoot: repository },
    { root: repository, repositoryRoot: repository },
  ]);
});
