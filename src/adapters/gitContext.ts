import { execFile } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import { normalize } from 'node:path';
import { promisify } from 'node:util';
import type { GitContext } from '../domain/session.js';
import type { GitOptions } from '../shared/protocol.js';
import { gitWarning } from '../shared/gitWarning.js';

const executeFile = promisify(execFile);

async function git(root: string, ...args: string[]) {
  const { stdout } = await executeFile('git', args, {
    cwd: root,
    timeout: 5000,
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
  });

  return stdout.replace(/\r?\n$/, '');
}

async function inspectCheckout(root: string) {
  const [directory, paths, branch] = await Promise.all([
    realpath(root),
    git(root, 'rev-parse', '--path-format=absolute', '--show-toplevel', '--git-common-dir'),
    git(root, 'symbolic-ref', '--quiet', 'HEAD').catch(() => ''),
  ]);
  const [top, common] = paths.split(/\r?\n/);
  if (!common || (await realpath(top)) !== directory)
    throw Error('Choose the root of a Git worktree.');

  return {
    common: await realpath(common),
    branch: branch.replace(/^refs\/heads\//, ''),
  };
}

async function readWorktrees(root: string, common: string, selected?: string) {
  const output = await git(root, 'worktree', 'list', '--porcelain', '-z');
  const records = output.split('\0\0').filter(Boolean);
  const repositoryRoot = normalize(records[0].split('\0')[0].slice('worktree '.length));
  const worktrees: GitOptions['worktrees'] = [];

  for (const record of records) {
    const [location, ...fields] = record.split('\0');
    const branch = fields
      .find((field) => field.startsWith('branch refs/heads/'))
      ?.slice('branch refs/heads/'.length);
    if (!branch) continue;

    const path = normalize(location.slice('worktree '.length));
    if (selected !== undefined && selected !== path) continue;
    const actual = await inspectCheckout(path).catch(() => undefined);
    if (actual?.common === common && actual.branch === branch) worktrees.push({ path, branch });
  }

  return { repositoryRoot, worktrees };
}

async function readBranches(root: string, current?: string) {
  const output = await git(
    root,
    'for-each-ref',
    '--format=%(refname)%00%(symref)',
    'refs/heads',
    'refs/remotes',
  );
  const branches: string[] = [];
  const remotes: string[] = [];
  let originDefault: string | undefined;

  for (const line of output.split(/\r?\n/)) {
    const [ref, target] = line.split('\0');
    if (ref === 'refs/remotes/origin/HEAD' && target)
      originDefault = target.slice('refs/remotes/'.length);
    if (ref.startsWith('refs/heads/')) branches.push(ref.slice('refs/heads/'.length));
    if (ref.startsWith('refs/remotes/') && !target) remotes.push(ref.slice('refs/remotes/'.length));
  }

  const bases = [...new Set([...branches, ...remotes])];
  const defaultBase = [originDefault, 'main', 'master', current, bases[0]].find(
    (base) => base && bases.includes(base),
  );
  return { branches, bases, defaultBase };
}

export async function readGitOptions(root: string, selected?: string): Promise<GitOptions> {
  const checkout = await inspectCheckout(root).catch(() => {
    throw Error(
      'Cannot read the Git checkout at ' + root + '. Check the directory and Git installation.',
    );
  });
  const current = checkout.branch || undefined;
  const [refs, locations] = await Promise.all([
    readBranches(root, current),
    readWorktrees(root, checkout.common, selected),
  ]);

  return { root, current, ...locations, ...refs };
}

export async function validateGitContext(root: string, context: GitContext) {
  const options = await readGitOptions(root, context.worktree);
  const warning = gitWarning(context, options);
  if (warning) throw Error(warning);
}
