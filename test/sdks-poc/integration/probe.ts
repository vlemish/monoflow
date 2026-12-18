import type { EventSink } from '../contract.js';
import { createCodex, type CodexClient, type ServerCall } from '../providers/codex.js';
import { createEvidence } from '../evidence.js';
import { createPipeline } from '../harness/pipeline.mjs';

export interface Probe {
  cwd: string;
  emit: EventSink;
  client: CodexClient;
  other(): Promise<CodexClient>;
  events: Array<{name: string; data: any}>;
  record(id: string, ok: boolean, detail: string): void;
  handle?: ServerCall;
}

export async function probe(label: string, experiment: (p: Probe) => Promise<void>) {
  const fixture = createPipeline('codex');
  const evidence = createEvidence('.test-results', 'codex');
  const clients: CodexClient[] = [];
  const events: Probe['events'] = [];
  let results = 0;
  async function other() {
    const client = createCodex((dir, name, data) => {
      if (dir === 'in') events.push({ name, data });
      evidence.emit(dir, name, data);
    }, {
      timeoutMs: 95_000,
      handle: async (method, params) => {
        if (context.handle) return context.handle(method, params);
        if (method.endsWith('/requestApproval')) return { decision: 'decline' };
        throw new Error('Unsupported');
      },
    });
    clients.push(client);
    evidence.setVersion((await client.connect()).version);
    return client;
  }
  const context: Probe = {
    cwd: fixture.root, emit: evidence.emit, get client() { return clients[0]; }, events, other,
    record(id, ok, detail) {
      results++;
      console.log(id, ok ? 'observed' : 'unverified', detail);
      evidence.record(id, ok ? 'passed' : 'inconclusive', detail, true);
    },
  };
  try {
    await other();
    await experiment(context);
    if (!results) throw new Error('Probe returned no observations');
  } catch (error) {
    evidence.record(label, 'failed', 'Experiment failed');
    throw error;
  } finally {
    await Promise.all(clients.map(client => client.close()));
    fixture.dispose();
    console.log('Evidence:', evidence.finish());
  }
}
