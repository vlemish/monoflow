import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { createEvidence } from '../evidence.js';
import { baseline, compare, gaps, run } from '../harness/run-claude.mjs';

const roots: string[] = [];
function fresh() {
  const root = mkdtempSync(join(tmpdir(), 'claude-run-'));
  roots.push(root);
  return root;
}
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, {recursive:true, force:true}); });

it('accounts for every Codex row with either a Claude probe or an explicit gap', () => {
  const sources = readdirSync('integration').filter(f => f.startsWith('claude-') || f === 'scenarios.ts')
    .map(f => readFileSync(join('integration',f), 'utf8')).join('\n');
  const ids = baseline().map(r => r.id);
  expect(ids).toHaveLength(63);
  expect(ids.filter(id => !sources.includes("record('" + id + "'") && !sources.includes("run('" + id + " ")))
    .toEqual(Object.keys(gaps));
});

it('stops after blocked authentication even if Vitest returned zero', () => {
  const root = fresh();
  expect(run(root, (file: string, pattern: string) => {
    expect([file, pattern]).toEqual(['claude.live', '^A02']);
    const e = createEvidence(root,'claude');
    e.record('A02 connect','blocked','missing');
    e.finish();
    return 0;
  })).toBe(2);
  expect(compare(root)[0].claude).toBe('blocked');
  expect(compare(fresh())[0].claude).toBe('not run');
});

it('runs Claude only, preserves mixed attempts and makes missing evidence fail the run', () => {
  for (const omit of [true, false]) {
    const root = fresh();
    let calls = 0;
    const status = run(root, (file: string) => {
      expect(file).toBe(++calls === 4 ? 'claude-probes.live' : 'claude.live');
      const e = createEvidence(root,'claude');
      if (calls < 4) e.record(['','A02 login','A04 echo','B01 models'][calls], 'passed','ok');
      else {
        for (const {id} of baseline()) {
          if (id in gaps || ['A02','A04','B01'].includes(id) || (omit && id === 'H01')) continue;
          e.record(id,'passed','observed');
        }
        e.record('F03','inconclusive','second attempt');
      }
      e.finish();
      return 0;
    });
    expect(status).toBe(omit ? 1 : 0);
    expect(calls).toBe(4);
    expect(compare(root).find(r => r.id === 'F03')?.claude).toBe('mixed');
  }
});
