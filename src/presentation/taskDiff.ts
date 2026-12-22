import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstat, readFile, readlink, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { promisify } from 'node:util';
import * as vscode from 'vscode';
import { validateGitContext } from '../adapters/gitContext.js';
import type { ChangeFile } from '../domain/gitChanges.js';
import type { GitContext, Task } from '../domain/session.js';

const executeFile = promisify(execFile);

const scheme = 'monoflow-git';

async function workingContent(root: string, path: string) {
  const file = join(root, path);
  const parent = relative(await realpath(root), await realpath(dirname(file)));
  if (isAbsolute(parent) || parent.split(sep)[0] === '..') throw Error('Path outside worktree.');

  const info = await lstat(file);
  if (info.isSymbolicLink()) return readlink(file);
  if (!info.isFile()) throw Error('Only files can be compared.');
  return readFile(file, 'utf8');
}

async function content(root: string, revision: string, path: string) {
  if (revision === 'worktree') return workingContent(root, path);
  if (revision !== 'index' && !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(revision))
    throw Error('Invalid revision.');

  const object = (revision === 'index' ? ':0:' : revision + ':') + path;
  const { stdout } = await executeFile('git', ['--no-optional-locks', 'cat-file', 'blob', object], {
    cwd: root,
    windowsHide: true,
    timeout: 15000,
    maxBuffer: 32 * 1024 * 1024,
  });
  return stdout;
}

export async function diffContents(context: GitContext, file: ChangeFile) {
  const local = [file.before, file.after].some((side) => side === 'index' || side === 'worktree');
  if (local) await validateGitContext(context.repositoryRoot, context);
  const root = local && context.worktree ? context.worktree : context.repositoryRoot;

  return Promise.all([
    file.status === 'added' ? '' : content(root, file.before, file.previousPath ?? file.path),
    file.status === 'deleted' ? '' : content(root, file.after, file.path),
  ]);
}

export function registerTaskDiff(getTask: (id: string) => Task) {
  const documents = new Map<string, string>();

  function snapshot(path: string, text: string) {
    const uri = vscode.Uri.from({ scheme, path: '/' + path, query: randomUUID() });
    documents.set(uri.query, text);
    return uri;
  }

  async function open(taskId: string, saved: GitContext, file: ChangeFile) {
    const context = getTask(taskId).git;
    if (!context || context !== saved) throw Error('Refresh task changes and try again.');

    const [before, after] = await diffContents(context, file);
    const left = snapshot(file.previousPath ?? file.path, before);
    const right = snapshot(file.path, after);
    try {
      const scope = file.layer ?? file.after.slice(0, 8);
      await vscode.commands.executeCommand(
        'vscode.diff',
        left,
        right,
        file.path + ' (' + scope + ')',
      );
    } catch (error) {
      documents.delete(left.query);
      documents.delete(right.query);
      throw error;
    }
  }

  return [
    vscode.workspace.registerTextDocumentContentProvider(scheme, {
      provideTextDocumentContent(uri) {
        return documents.get(uri.query);
      },
    }),
    vscode.workspace.onDidCloseTextDocument(({ uri }) => {
      if (uri.scheme === scheme) documents.delete(uri.query);
    }),
    vscode.commands.registerCommand('monoflow.openTaskDiff', open),
  ];
}
