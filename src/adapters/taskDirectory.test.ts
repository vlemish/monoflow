import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, symlink, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { prepareTaskDirectory } from './taskDirectory.js';

it('keeps task files across runs and separates tasks from model discovery', async () => {
  const storage = await mkdtemp(join(tmpdir(), 'monoflow-directories-'));
  const taskId = randomUUID();

  try {
    const directory = await prepareTaskDirectory(storage, taskId);
    await writeFile(join(directory, 'result.txt'), 'saved');

    const resumed = await prepareTaskDirectory(storage, taskId);
    const other = await prepareTaskDirectory(storage, randomUUID());
    const discovery = await prepareTaskDirectory(storage);

    expect(await readFile(join(resumed, 'result.txt'), 'utf8')).toBe('saved');
    expect(new Set([resumed, other, discovery]).size).toBe(3);
  } finally {
    await rm(storage, { recursive: true, force: true });
  }
});

it('rejects invalid identifiers and redirected task directories', async () => {
  const storage = await mkdtemp(join(tmpdir(), 'monoflow-directories-'));
  const taskId = randomUUID();

  try {
    await symlink(storage, join(storage, 'task-' + taskId), 'junction');

    await expect(prepareTaskDirectory(storage, '../other')).rejects.toThrow('Invalid task');
    await expect(prepareTaskDirectory(storage, taskId)).rejects.toThrow('redirect');
  } finally {
    await rm(storage, { recursive: true, force: true });
  }
});
