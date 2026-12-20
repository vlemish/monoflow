import { mkdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';

export async function prepareTaskDirectory(storage: string, taskId?: string) {
  if (taskId !== undefined && !/^[a-f0-9-]{36}$/i.test(taskId)) {
    throw Error('Invalid task identifier.');
  }

  const parent = await realpath(storage);
  const name = taskId === undefined ? 'model-discovery' : 'task-' + taskId;
  const directory = join(parent, name);
  await mkdir(directory, { recursive: true, mode: 0o700 });

  if ((await realpath(directory)) !== directory) {
    throw Error('The task directory must not redirect to another location.');
  }

  return directory;
}
