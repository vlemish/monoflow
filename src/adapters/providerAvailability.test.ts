import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { providerAvailability } from './providerAvailability.js';

let temporaryDirectory: string | undefined;

afterEach(async () => {
  vi.unstubAllEnvs();
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
  temporaryDirectory = undefined;
});

it('checks configured executable paths without launching them', async () => {
  temporaryDirectory = await mkdtemp(join(tmpdir(), 'monoflow-provider-'));
  const codex = join(temporaryDirectory, process.platform === 'win32' ? 'codex.exe' : 'codex');
  await writeFile(codex, '', { mode: 0o755 });

  expect(
    await providerAvailability({ codex, claude: join(temporaryDirectory, 'missing') }),
  ).toEqual({
    codex: true,
    claude: false,
  });
});

it('finds commands on PATH and rejects blank commands', async () => {
  temporaryDirectory = await mkdtemp(join(tmpdir(), 'monoflow-provider-path-'));
  const executable = join(
    temporaryDirectory,
    process.platform === 'win32' ? 'claude.EXE' : 'claude',
  );
  await writeFile(executable, '', { mode: 0o755 });

  vi.stubEnv('PATH', temporaryDirectory);

  expect(await providerAvailability({ codex: '  ', claude: 'claude' })).toEqual({
    codex: false,
    claude: true,
  });
});

it('rejects directories and files without execute permission', async () => {
  temporaryDirectory = await mkdtemp(join(tmpdir(), 'monoflow-provider-'));
  const file = join(temporaryDirectory, 'readme.txt');
  await writeFile(file, '', { mode: 0o644 });

  expect(await providerAvailability({ codex: temporaryDirectory, claude: file })).toEqual({
    codex: false,
    claude: false,
  });
});
