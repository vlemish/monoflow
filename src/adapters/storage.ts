import { Worker } from 'node:worker_threads';
import { join } from 'node:path';
import type { Task } from '../domain/session.js';
export function storage(path: string) {
  const worker = new Worker(join(__dirname, 'catalog.worker.js'), { workerData: path });
  const pending = new Map<
    number,
    { resolve: (data: Task[]) => void; reject: (error: Error) => void }
  >();
  let sequence = 0;
  let failure: Error | undefined;
  worker.on('message', ({ id, data, error }) => {
    const request = pending.get(id);
    pending.delete(id);
    if (error) request?.reject(Error(error));
    else request?.resolve(data);
  });
  function fail(error: Error) {
    failure = error;
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  }
  worker.on('error', fail);
  worker.on('exit', () => fail(Error('Storage closed')));
  function call(value: Task | string[] | null) {
    return new Promise<Task[]>((resolve, reject) => {
      if (failure) return reject(failure);
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      worker.postMessage({ id, value });
    });
  }
  return {
    list: (roots: string[]) => call(roots),
    save: async (value: Task) => {
      await call(value);
    },
    close: async () => {
      await call(null);
    },
  };
}
