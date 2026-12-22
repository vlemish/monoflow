import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ChangeFile } from '../domain/gitChanges.js';

const executeFile = promisify(execFile);

export async function git(root: string, ...args: string[]): Promise<string> {
  const { stdout } = await executeFile('git', ['--no-optional-locks', ...args], {
    cwd: root,
    timeout: 15000,
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
  });
  return stdout;
}

function statusOf(code: string): ChangeFile['status'] {
  if (code.startsWith('R')) return 'renamed';
  if (code === 'A') return 'added';
  if (code === 'D') return 'deleted';
  return 'modified';
}

export async function diffFiles(
  root: string,
  before: string,
  after: string,
  layer?: ChangeFile['layer'],
) {
  const revisions: string[] = [];
  if (after === 'index') revisions.push('--cached');
  if (before !== 'index') revisions.push(before);
  if (after !== 'index' && after !== 'worktree') revisions.push(after);

  const output = await git(
    root,
    'diff',
    '--no-ext-diff',
    '--name-status',
    '-z',
    '-M',
    ...revisions,
    '--',
  );
  const fields = output.split('\0');
  const files: ChangeFile[] = [];
  for (let index = 0; fields[index];) {
    const status = statusOf(fields[index++]);
    const previousPath = status === 'renamed' ? fields[index++] : undefined;
    files.push({ status, previousPath, path: fields[index++], before, after, layer });
  }
  return files;
}

export async function uncommittedFiles(root: string, head: string) {
  const [staged, unstaged, paths] = await Promise.all([
    diffFiles(root, head, 'index', 'staged'),
    diffFiles(root, 'index', 'worktree', 'unstaged'),
    git(root, 'ls-files', '--others', '--exclude-standard', '-z'),
  ]);
  const untracked: ChangeFile[] = paths
    .split('\0')
    .filter(Boolean)
    .map((path) => ({
      path,
      status: 'added',
      layer: 'untracked',
      before: 'index',
      after: 'worktree',
    }));
  return [...staged, ...unstaged, ...untracked];
}

export async function localChanges(root: string, head: string, mergeBase: string) {
  const [uncommitted, all] = await Promise.all([
    uncommittedFiles(root, head),
    diffFiles(root, mergeBase, 'worktree'),
  ]);
  const byPath = new Map(all.map((file) => [file.path, file]));
  for (const file of uncommitted) {
    if (file.layer !== 'untracked') continue;
    const previous = byPath.get(file.path);
    byPath.set(file.path, {
      path: file.path,
      status: previous ? 'modified' : 'added',
      before: mergeBase,
      after: 'worktree',
    });
  }
  return { uncommitted, all: [...byPath.values()] };
}
