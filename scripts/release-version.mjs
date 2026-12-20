import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import semver from 'semver';

export function releaseVersion(current, bump, channel, tags) {
  if (!['patch', 'minor', 'major'].includes(bump) || !['stable', 'beta'].includes(channel)) {
    throw new Error('Expected patch, minor or major and a stable or beta channel.');
  }

  const base = semver.inc(current, bump);
  if (!base) throw new Error(`Invalid package version: ${current}`);
  if (channel === 'stable') return base;

  const prefix = `${base}-beta.`;
  let counter = 0;
  for (const version of [current, ...tags.map((tag) => tag.slice(1))]) {
    if (!version.startsWith(prefix)) continue;

    const suffix = version.slice(prefix.length);
    if (/^\d+$/.test(suffix)) counter = Math.max(counter, Number(suffix));
  }

  return `${prefix}${counter + 1}`;
}

if (import.meta.main) {
  const [bump, channel] = process.argv.slice(2);
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  const tags = execFileSync('git', ['tag', '--list', 'v*'], { encoding: 'utf8' }).split('\n');

  process.stdout.write(releaseVersion(version, bump, channel, tags));
}
