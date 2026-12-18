import { it } from 'vitest';
import { createClaude, type ClaudeClient } from '../providers/claude.js';
import { createEvidence } from '../evidence.js';
import { createPipeline } from '../harness/pipeline.mjs';

export interface ClaudeProbe {
  client: ClaudeClient;
  cwd: string;
  events: Array<{ name: string; data: any }>;
  record(id: string, ok: boolean, detail: string): void;
  other(): Promise<ClaudeClient>;
}

export function claudeProbe(name: string, experiment: (p: ClaudeProbe) => Promise<void>) {
  it(name, async ctx => {
    const fixture = createPipeline('claude');
    const evidence = createEvidence(process.env.MONOFLOW_CLAUDE_RESULTS ?? '.test-results', 'claude');
    const clients: ClaudeClient[] = [];
    const events: ClaudeProbe['events'] = [];
    async function other() {
      const client = createClaude((dir, label, data) => {
        if (dir === 'in') events.push({ name: label, data });
        evidence.emit(dir, label, data);
      });
      clients.push(client);
      evidence.setVersion((await client.connect()).version);
      return client;
    }
    let checks = 0;
    try {
      const client = await other();
      await experiment({
        client, cwd: fixture.root, events, other,
        record(id, ok, detail) {
          checks++;
          console.log(id, ok ? 'observed' : 'unverified', detail);
          evidence.record(id, ok ? 'passed' : 'inconclusive', detail, true);
        },
      });
      if (!checks) throw new Error('No observations recorded');
    } catch (error) {
      if (error instanceof Error && error.message.includes('subscription login')) {
        evidence.record(name, 'blocked', 'Verify installed CLI and subscription');
        ctx.skip('Claude Code subscription required');
      } else {
        evidence.record(name, 'failed', 'Probe failed', true);
        throw error;
      }
    } finally {
      await Promise.allSettled(clients.map(c => c.close()));
      console.log('Evidence:', evidence.finish());
      fixture.dispose();
    }
  }, 300_000);
}
