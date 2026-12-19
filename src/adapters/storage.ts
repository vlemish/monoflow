import { Worker } from 'node:worker_threads';
import { join } from 'node:path';
import type { Task } from '../domain/session.js';

export function storage(path: string) {
  const worker = new Worker(join(__dirname, 'catalog.worker.js'), { workerData: path });
  const pendingRequests = new Map<
    number,
    { resolve: (data: Task[]) => void; reject: (error: Error) => void }
  >();
  let lastRequestId = 0;
  let workerFailure: Error | undefined;

  worker.on('message', ({ id, data, error }) => {
    const request = pendingRequests.get(id);
    pendingRequests.delete(id);

    if (error) request?.reject(Error(error));
    else request?.resolve(data);
  });

  function rejectPendingRequests(error: Error) {
    workerFailure = error;
    for (const request of pendingRequests.values()) request.reject(error);
    pendingRequests.clear();
  }

  worker.on('error', rejectPendingRequests);
  worker.on('exit', () => rejectPendingRequests(Error('Storage closed')));

  function sendRequest(value: Task | string[] | null) {
    return new Promise<Task[]>((resolve, reject) => {
      if (workerFailure) return reject(workerFailure);

      const id = ++lastRequestId;
      pendingRequests.set(id, { resolve, reject });
      worker.postMessage({ id, value });
    });
  }

  return {
    list: (roots: string[]) => sendRequest(roots),
    save: async (value: Task) => {
      await sendRequest(value);
    },
    close: async () => {
      await sendRequest(null);
    },
  };
}
