import { parentPort, workerData } from 'node:worker_threads';
import { catalog } from './catalog.js';
import type { Task } from '../domain/session.js';

type CatalogRequest = { id: number; value: Task | string[] | null };

const store = catalog(workerData);

function runCatalogOperation(value: CatalogRequest['value']) {
  if (value === null) return store.close();
  if (Array.isArray(value)) return store.list(value);

  return store.save(value);
}

function handleCatalogRequest({ id, value }: CatalogRequest) {
  try {
    const data = runCatalogOperation(value);
    parentPort!.postMessage({ id, data });

    if (value === null) parentPort!.close();
  } catch (error) {
    parentPort!.postMessage({ id, error: String(error) });
  }
}

parentPort!.on('message', handleCatalogRequest);
