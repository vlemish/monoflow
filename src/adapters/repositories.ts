import { readdir } from 'node:fs/promises';
import { basename, dirname, join, normalize } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const excludedDirectories = new Set(['node_modules', '.venv', '.cache', '.vscode-test']);

const scanBatchSize = 16;

const executeFile = promisify(execFile);

async function inspectDirectory(directory: string) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const marker = entries.find(
    (entry) => entry.name === '.git' && (entry.isDirectory() || entry.isFile()),
  );

  if (marker) {
    const repositoryRoot = marker.isFile() ? await resolveMainRoot(directory) : directory;
    return { repository: { root: directory, repositoryRoot }, children: [] };
  }

  const children = entries
    .filter((entry) => entry.isDirectory() && !excludedDirectories.has(entry.name))
    .map((entry) => join(directory, entry.name));

  return { repository: undefined, children };
}

async function discoverInFolder(folder: string) {
  const pending = [folder];
  const repositories: WorkspaceRepository[] = [];

  while (pending.length) {
    const batch = pending.splice(-scanBatchSize);
    const results = await Promise.all(batch.map(inspectDirectory));

    for (const { repository, children } of results) {
      if (repository) repositories.push(repository);
      for (const child of children) pending.push(child);
    }
  }

  return repositories.length ? repositories : [{ root: folder, repositoryRoot: folder }];
}

interface WorkspaceRepository {
  root: string;
  repositoryRoot: string;
}

async function resolveMainRoot(root: string) {
  try {
    const { stdout } = await executeFile(
      'git',
      ['-C', root, 'rev-parse', '--path-format=absolute', '--git-common-dir'],
      { timeout: 5000, windowsHide: true },
    );
    const commonDirectory = normalize(stdout.trimEnd());

    // Submodules can also use a .git file, with a private directory under modules/.
    if (basename(commonDirectory) === '.git') return dirname(commonDirectory);
  } catch {
    // A broken link or unavailable Git should not hide the workspace folder.
  }

  return root;
}

export async function discoverWorkspaceRepositories(folders: string[]) {
  const repositories = new Map<string, WorkspaceRepository>();

  for (const folder of folders) {
    for (const repository of await discoverInFolder(folder)) {
      repositories.set(repository.root, repository);
    }
  }

  return [...repositories.values()].sort((first, second) => first.root.localeCompare(second.root));
}
