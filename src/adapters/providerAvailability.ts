import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import type { Provider } from '../domain/session.js';

export async function isExecutable(path: string) {
  try {
    await access(path, constants.X_OK);
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

async function isAvailable(command: string) {
  if (!command.trim()) return false;

  const explicitPath =
    command.includes('/') || (process.platform === 'win32' && command.includes('\\'));
  const directories = explicitPath
    ? ['']
    : (process.env.PATH ?? '').split(delimiter).filter(Boolean);
  const names =
    process.platform === 'win32' && !/\.(exe|com)$/i.test(command)
      ? [command + '.exe', command + '.com']
      : [command];

  for (const directory of directories) {
    for (const name of names) {
      if (await isExecutable(join(directory, name))) return true;
    }
  }

  return false;
}

export async function providerAvailability(executables: Record<Provider, string>) {
  const [codex, claude] = await Promise.all([
    isAvailable(executables.codex),
    isAvailable(executables.claude),
  ]);

  return { codex, claude };
}
