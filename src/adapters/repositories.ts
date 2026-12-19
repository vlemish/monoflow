import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

const excludedDirectories = new Set(['node_modules', '.venv', '.cache', '.vscode-test']);

const scanBatchSize = 16;

async function inspectDirectory(directory: string) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const hasGitMarker = entries.some(
    (entry) => entry.name === '.git' && (entry.isDirectory() || entry.isFile()),
  );

  if (hasGitMarker) return { repository: directory, children: [] };

  const children = entries
    .filter((entry) => entry.isDirectory() && !excludedDirectories.has(entry.name))
    .map((entry) => join(directory, entry.name));

  return { repository: undefined, children };
}

async function discoverInFolder(folder: string) {
  const pending = [folder];
  const repositories: string[] = [];

  while (pending.length) {
    const batch = pending.splice(-scanBatchSize);
    const results = await Promise.all(batch.map(inspectDirectory));

    for (const { repository, children } of results) {
      if (repository) repositories.push(repository);
      for (const child of children) pending.push(child);
    }
  }

  return repositories.length ? repositories : [folder];
}

export async function discoverRepositories(workspaceFolders: string[]): Promise<string[]> {
  const roots = new Set<string>();

  for (const folder of workspaceFolders) {
    for (const repository of await discoverInFolder(folder)) roots.add(repository);
  }

  return [...roots].sort((first, second) => first.localeCompare(second));
}
