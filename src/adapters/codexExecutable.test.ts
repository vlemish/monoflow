import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { bundledCodexPath, resolveCodexExecutable } from './codexExecutable.js';

it('uses the extension layout for each supported host', () => {
  expect(bundledCodexPath('ext', 'linux', 'x64')).toBe(join('ext', 'bin', 'linux-x86_64', 'codex'));
  expect(bundledCodexPath('ext', 'darwin', 'arm64')).toBe(
    join('ext', 'bin', 'macos-aarch64', 'codex'),
  );
  expect(bundledCodexPath('ext', 'win32', 'x64')).toBe(
    join('ext', 'bin', 'windows-x86_64', 'codex.exe'),
  );
  expect(bundledCodexPath('ext', 'linux', 'ia32')).toBeUndefined();
});

it('prefers an explicit command, then an executable bundle, then PATH', async () => {
  const extension = await mkdtemp(join(tmpdir(), 'monoflow-codex-'));

  try {
    expect(await resolveCodexExecutable('')).toBe('codex');
    expect(await resolveCodexExecutable('', extension)).toBe('codex');

    const binary = bundledCodexPath(extension, process.platform, process.arch);
    if (!binary) return;

    await mkdir(dirname(binary), { recursive: true });
    await writeFile(binary, '', { mode: 0o755 });

    expect(await resolveCodexExecutable('', extension)).toBe(binary);
    expect(await resolveCodexExecutable('codex', extension)).toBe('codex');
    expect(await resolveCodexExecutable('custom-codex', extension)).toBe('custom-codex');
  } finally {
    await rm(extension, { recursive: true, force: true });
  }
});
