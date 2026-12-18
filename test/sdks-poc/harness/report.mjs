import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function report(root) {
  const rows = new Map();
  const failures = [];
  for (const dir of readdirSync(root).sort()) {
    if (!/^evidence-codex-\d+-[a-z0-9]+$/.test(dir)) continue;
    const path = join(root, dir, 'summary.json');
    if (!existsSync(path)) continue;
    const { version, scenarios } = JSON.parse(readFileSync(path, 'utf8'));
    for (const s of scenarios) {
      const entry = { version, outcome: s.outcome, detail: s.detail, run: dir };
      if (s.outcome === 'failed') failures.push({ title: s.title, ...entry });
      const key = version + '/' + s.id;
      const row = rows.get(key) ?? { title: s.title, version, runs: [] };
      row.runs.push(entry);
      rows.set(key, row);
    }
  }
  const checks = [...rows.values()].sort((a,b) => a.title.localeCompare(b.title));
  const lines = ['# Codex observations', '', 'Counts include all recorded attempts per CLI version. An inconclusive probe does not establish that a feature is unavailable.', '',
    '| Check | CLI | Observed / runs | Latest | Evidence |', '|---|---|---|---|---|'];
  for (const { title, version, runs } of checks) {
    const last = runs.at(-1);
    const passes = runs.filter(r => r.outcome === 'passed').length;
    lines.push(`| ${title} | ${version} | ${passes}/${runs.length} | ${last.outcome} | [${last.detail}](${last.run}/capabilities.md) |`);
  }
  if (failures.length) {
    lines.push('', '## Failed attempts including earlier harness versions', '');
    for (const f of failures) lines.push(`- [${f.title}](${f.run}/capabilities.md)`);
  }
  if (!checks.length) throw new Error('No Codex results found. Run a Codex probe first.');
  writeFileSync(join(root, 'codex.md'), lines.join('\n') + '\n');
  writeFileSync(join(root, 'codex.json'), JSON.stringify(checks, null, 2) + '\n');
  return checks.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(report('.test-results'), 'checks in .test-results/codex.md and .test-results/codex.json');
}
