import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { join } from 'node:path';

const platforms = new Map([
  ['linux', 'linux'],
  ['darwin', 'macos'],
  ['win32', 'windows'],
]);

const architectures = new Map([
  ['x64', 'x86_64'],
  ['arm64', 'aarch64'],
]);

export function bundledCodexPath(extensionPath: string, platform: string, architecture: string) {
  const system = platforms.get(platform);
  const processor = architectures.get(architecture);
  if (!system || !processor) return undefined;

  const executable = platform === 'win32' ? 'codex.exe' : 'codex';
  return join(extensionPath, 'bin', `${system}-${processor}`, executable);
}

async function isExecutable(path: string) {
  try {
    await access(path, constants.X_OK);
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

export async function resolveCodexExecutable(configured: string, extensionPath?: string) {
  const override = configured.trim();
  if (override) return override;
  if (!extensionPath) return 'codex';

  const bundled = bundledCodexPath(extensionPath, process.platform, process.arch);
  if (bundled && (await isExecutable(bundled))) return bundled;

  return 'codex';
}
