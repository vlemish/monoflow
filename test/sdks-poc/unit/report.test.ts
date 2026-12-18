import { expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createEvidence } from '../evidence.js';
import { report } from '../harness/report.mjs';

it('keeps mixed outcomes visible and isolates versions and providers', () => {
  const dir = mkdtempSync(join(tmpdir(), 'report-'));
  try {
    for (const [name, version, outcome] of [
      ['codex', '1.0.0', 'passed'], ['codex', '1.0.0', 'inconclusive'],
      ['codex', '2.0.0', 'passed'], ['claude', '3.0.0', 'blocked'],
    ] as const) {
      const run = createEvidence(dir, name);
      run.setVersion(version);
      run.record('M07', outcome, 'Approval gate');
      run.finish();
    }
    expect(report(dir)).toBe(2);
    const matrix = readFileSync(join(dir, 'codex.md'), 'utf8');
    expect(matrix).toContain('1.0.0 | 1/2');
    expect(matrix).toContain('2.0.0 | 1/1');
    expect(matrix).not.toContain('3.0.0');
    expect(report(dir, 'claude')).toBe(1);
    expect(readFileSync(join(dir, 'claude.md'), 'utf8')).toContain('blocked');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
