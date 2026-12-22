import { lstat } from 'node:fs/promises';
import { join } from 'node:path';
import type { ChangeFile } from '../domain/gitChanges.js';
import type { BaselineFile, GitBaseline, GitContext } from '../domain/session.js';
import { git, uncommittedFiles } from './gitFiles.js';

async function gitValue(root: string, ...args: string[]) {
  return (await git(root, ...args)).trim();
}

async function fingerprint(root: string, file: ChangeFile) {
  if (file.status === 'deleted') return 'deleted';
  if (file.after === 'worktree') {
    const stat = await lstat(join(root, file.path));
    if (!stat.isFile()) return '';
    return gitValue(root, 'hash-object', '--no-filters', '--', file.path);
  }

  const revision = file.after === 'index' ? '' : file.after;
  return gitValue(root, 'rev-parse', '--verify', '--end-of-options', revision + ':' + file.path);
}

export async function fingerprintFiles(root: string, files: ChangeFile[]): Promise<BaselineFile[]> {
  const result: BaselineFile[] = [];
  for (let offset = 0; offset < files.length; offset += 8) {
    const batch = files.slice(offset, offset + 8);
    result.push(
      ...(await Promise.all(
        batch.map(async (file): Promise<BaselineFile> => ({
          path: file.path,
          previousPath: file.previousPath,
          layer: file.layer ?? 'unstaged',
          fingerprint: await fingerprint(root, file).catch(() => ''),
        })),
      )),
    );
  }
  return result;
}

export async function captureBaseline(context: GitContext): Promise<GitBaseline | undefined> {
  const { repositoryRoot, branch, worktree } = context;
  const ref = 'refs/heads/' + branch;
  try {
    const head = await gitValue(repositoryRoot, 'rev-parse', '--verify', ref);
    const capturedAt = Date.now();
    if (!worktree) return { head, capturedAt, files: [] };
    if ((await gitValue(worktree, 'symbolic-ref', 'HEAD')) !== ref) return undefined;

    const uncommitted = await uncommittedFiles(worktree, head);
    const files = await fingerprintFiles(worktree, uncommitted);
    if ((await gitValue(worktree, 'rev-parse', 'HEAD')) !== head) return undefined;
    return { head, capturedAt, files };
  } catch {
    // Keep task creation available when Git evidence is incomplete.
    return undefined;
  }
}
