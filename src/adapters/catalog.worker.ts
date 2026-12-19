import { parentPort, workerData } from 'node:worker_threads';
import { catalog } from './catalog.js';
import type { Task } from '../domain/session.js';
const store = catalog(workerData);
parentPort!.on('message', ({ id, value }: { id: number; value: Task | string[] | null }) => {
  try {
    const data =
      value === null ? store.close() : Array.isArray(value) ? store.list(value) : store.save(value);
    parentPort!.postMessage({ id, data });
    if (value === null) parentPort!.close();
  } catch (error) {
    parentPort!.postMessage({ id, error: String(error) });
  }
});
