import { randomUUID } from 'node:crypto';
import { afterAll, it } from 'vitest';
import type { EventSink, Provider } from '../contract.js';
import { createEvidence } from '../evidence.js';
import { createPipeline } from '../harness/pipeline.mjs';

export function scenarios(name: 'codex' | 'claude', create: (emit: EventSink) => Provider) {
  const evidence = createEvidence((name === 'claude' && process.env.MONOFLOW_CLAUDE_RESULTS) || '.test-results', name);
  afterAll(() => { console.log('Evidence:', evidence.finish()); });

  const run = (id: string, fn: (p: Provider, cwd: string) => Promise<void>) => {
    it(id, async ctx => {
      const fixture = createPipeline(name, { delegate: false });
      const provider = create(evidence.emit);
      let outcome: 'passed' | 'failed' | 'blocked' = 'failed';
      let detail = 'scenario failed';
      try {
        try {
          const connection = await provider.connect();
          evidence.setVersion(connection.version);
        } catch (error) {
          if (!(error instanceof Error) || !/subscription|requires ChatGPT|ENOENT/.test(error.message)) throw error;
          outcome = 'blocked';
          detail = 'Check installed CLI and subscription authentication';
          ctx.skip(detail);
        }
        await fn(provider, fixture.root);
        outcome = 'passed';
        detail = 'completed';
      } finally {
        evidence.record(id, outcome, detail);
        try { await provider.close(); } finally { fixture.dispose(); }
      }
    });
  };

  run('A02 connect subscription preflight', async () => {});
  run('B01 models', async p => { const models = await p.models(); if (!models.length) throw new Error('No models'); });
  run('H01 discover all fixture skills', async (p, cwd) => {
    const skills = new Set(await p.skills(cwd));
    for (const skill of ['monoflow-pipeline', 'monoflow-publish', 'monoflow-propose']) if (!skills.has(skill)) throw new Error('Missing fixture skill');
  });
  run('A04 send one random echo', async (p, cwd) => {
    const id = await p.start(cwd); const marker = `ECHO-${randomUUID()}`;
    const reply = await p.send(id, `Reply with exactly this marker: ${marker}`);
    if (!reply.text.includes(marker)) throw new Error('Echo marker missing');
  });
  run('C04 history of one random echo', async (p, cwd) => {
    const id = await p.start(cwd); const marker = `HISTORY-${randomUUID()}`;
    await p.send(id, `Reply with exactly this marker: ${marker}`);
    if (!(await p.history(id)).some(text => text.trim() === marker)) throw new Error('History marker missing');
  });
  run('C05 resume after close and recreate', async (p, cwd) => {
    const id = await p.start(cwd); const marker = `RESUME-${randomUUID()}`;
    await p.send(id, `Remember this marker for the next turn: ${marker}`);
    await p.close();
    const resumed = create(evidence.emit);
    try {
      await resumed.connect();
      await resumed.resume(id, cwd);
      const reply = await resumed.send(id, 'What marker did I ask you to remember? Reply with the marker only.');
      if (!reply.text.includes(marker)) throw new Error('Resumed session did not recall marker');
    } finally { await resumed.close(); }
  });
}
