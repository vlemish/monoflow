import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { report } from './report.mjs';

// Keep one source of truth for the recorded Codex outcomes.
export function baseline() {
  const doc = ['1', '2'].map(part => readFileSync(new URL(`../../../docs/integrations/codex_recorded_check_matrix_${part}.md`, import.meta.url), 'utf8')).join('\n');
  const rows = [...doc.matchAll(/^\| (\S+) \| ([^|]+) \| (\d+\/\d+) \| (\w+) \|$/gm)]
    .map(([,id, label, attempts, codex]) => ({id, label, attempts, codex}));
  if (!rows.length || new Set(rows.map(r => r.id)).size !== rows.length) throw Error('Invalid Codex matrix');
  return rows;
}

export const gaps = {
  'C06-events': 'Local Query has no second-client event subscription for an existing turn',
  'C06-status': 'No independent reattachment to the live Query. C06-history tests saved replies only',
  F08: 'Parent-mediated feedback is checked separately in F19',
  'F08-active': 'No private child input channel tested through local Query',
  'F08-steer': 'Local Query input targets the parent, with no child steering address',
  'P05-list': 'No hook listing method on Query. P06 checks actual hook execution',
  reconnect: 'Superseded Codex stdio proxy experiment',
};

export function compare(root) {
  const observations = new Map();
  if (readdirSync(root).some(d => d.startsWith('evidence-claude-') && existsSync(join(root,d,'summary.json')))) {
    report(root, 'claude');
    for (const row of JSON.parse(readFileSync(join(root, 'claude.json'), 'utf8'))) {
      const id = row.title.split(' ')[0];
      observations.set(id, [...(observations.get(id) ?? []), ...row.runs]);
    }
  }
  const rows = baseline().map(row => {
    const runs = observations.get(row.id) ?? [];
    const outcomes = new Set(runs.map(r => r.outcome));
    const claude = outcomes.size > 1 ? 'mixed' : runs[0]?.outcome ??
      (row.id === 'reconnect' ? 'superseded' : gaps[row.id] ? 'unverified' : 'not run');
    return { ...row, claude, reason: gaps[row.id], runs };
  });
  const lines = ['# Claude comparison with the Codex snapshot', '',
    'Codex shows the latest recorded outcome. Claude includes only this run. Mixed means attempts differed.',
    observations.size ? 'See [all Claude observations](claude.md) for additional checks.' : 'No Claude evidence collected.', '',
    '| ID | Codex check | Codex | Claude | Evidence or limitation |', '|---|---|---|---|---|'];
  for (const r of rows) {
    const evidence = r.runs.map(a => '[' + a.detail + '](' + a.run + '/capabilities.md)').join(' · ');
    lines.push('| ' + [r.id, r.label, r.codex, r.claude, evidence || r.reason || ''].join(' | ') + ' |');
  }
  lines.push('', '## Parent-mediated decisions', '',
    '| Check | Claude | Evidence |', '|---|---|---|');
  for (const id of ['F12','F16','F17','F19','F20','F21','F23']) {
    const attempts = observations.get(id) ?? [];
    if (!attempts.length) lines.push('| ' + id + ' | not run | |');
    for (const a of attempts) lines.push('| ' + id + ' | ' + a.outcome + ' | [' + a.detail + '](' + a.run + '/capabilities.md) |');
  }
  writeFileSync(join(root, 'comparison.md'), lines.join('\n') + '\n');
  writeFileSync(join(root, 'comparison.json'), JSON.stringify(rows, null, 2) + '\n');
  return rows;
}

export function run(root, invoke) {
  let failed = false;
  let rows;
  // Stop before further subscription usage if authentication or the small echo fails.
  for (const [file, pattern, gate] of [
    ['claude.live', '^A02', 'A02'], ['claude.live', '^A04', 'A04'],
    ['claude.live', '^(?!A02|A04)'], ['claude-probes.live', '.'],
  ]) {
    const status = invoke(file, pattern);
    rows = compare(root);
    if (status !== 0) {
      if (gate || status === null) return 1;
      failed = true;
    }
    if (gate && !rows.some(r => r.id === gate && r.claude === 'passed')) return 2;
    if (rows.some(r => r.runs.some(a => a.outcome === 'blocked'))) return 2;
  }
  const counts = {};
  for (const {claude} of rows) counts[claude] = (counts[claude] ?? 0) + 1;
  console.log('Claude outcomes', counts);
  const all = JSON.parse(readFileSync(join(root, 'claude.json'), 'utf8'));
  if (all.some(row => row.runs.some(r => r.outcome === 'blocked'))) return 2;
  return failed || counts['not run'] || all.some(row => row.runs.some(r => r.outcome === 'failed')) ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length > 2) throw Error('Use test:claude:basic or test:claude:probes for filters');
  mkdirSync('.test-results', { recursive: true });
  const root = mkdtempSync('.test-results/claude-run-');
  process.exitCode = run(root, (file, pattern) => {
    const result = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--config',
      'vitest.live.ts', file, '--reporter=verbose', '-t', pattern], {
      stdio: 'inherit', env: { ...process.env, MONOFLOW_CLAUDE_RESULTS: root },
    });
    if (result.error) console.error(result.error.message);
    return result.status;
  });
  console.log('Comparison', join(root, 'comparison.md'));
  if (process.exitCode === 2) console.error('Blocked. Check Claude Code subscription login and CLI availability.');
}
