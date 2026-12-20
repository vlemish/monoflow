const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  runTests,
  downloadAndUnzipVSCode,
  resolveCliArgsFromVSCodeExecutablePath,
} = require('@vscode/test-electron');

async function main() {
  delete process.env.ELECTRON_RUN_AS_NODE;
  delete process.env.VSCODE_IPC_HOOK_CLI;
  const minimum = require('../../package.json').engines.vscode.replace(/^\^/, '');
  const vscodeExecutablePath =
    process.env.VSCODE_EXECUTABLE_PATH ||
    (await downloadAndUnzipVSCode(process.env.VSCODE_VERSION || minimum));
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'monoflow-vscode-'));
  try {
    const workspace = path.join(profile, 'workspace');
    const extensions = path.join(profile, 'extensions');
    const args = ['--user-data-dir', path.join(profile, 'user'), '--extensions-dir', extensions];
    await fs.mkdir(workspace);
    const vsix = path.resolve(__dirname, '../../monoflow.vsix');
    console.log('VSIX bytes:', (await fs.stat(vsix)).size);
    const windows = process.platform === 'win32';
    const [cli, ...cliArgs] = windows
      ? [
          vscodeExecutablePath,
          path.join(path.dirname(vscodeExecutablePath), 'resources', 'app', 'out', 'cli.js'),
        ]
      : resolveCliArgsFromVSCodeExecutablePath(vscodeExecutablePath, {
          reuseMachineInstall: true,
        });
    execFileSync(cli, [...cliArgs, ...args, '--install-extension', vsix], {
      stdio: 'inherit',
      env: windows ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env,
      timeout: 60000,
    });
    const installed = (await fs.readdir(extensions)).find((name) =>
      name.startsWith('monoflow.monoflow-'),
    );
    if (!installed) throw new Error('VSIX installation failed');
    await runTests({
      reuseMachineInstall: true,
      vscodeExecutablePath,
      extensionDevelopmentPath: path.join(extensions, installed),
      extensionTestsPath: path.join(__dirname, 'suite.cjs'),
      launchArgs: [...args, '--new-window', '--disable-workspace-trust', '--disable-updates'],
      extensionTestsEnv: { MONOFLOW_EMPTY_WINDOW: '1' },
    });
    await runTests({
      reuseMachineInstall: true,
      vscodeExecutablePath,
      extensionDevelopmentPath: path.join(extensions, installed),
      extensionTestsPath: path.join(__dirname, 'suite.cjs'),
      launchArgs: [workspace, ...args, '--disable-workspace-trust', '--disable-updates'],
      extensionTestsEnv: { MONOFLOW_TEST_DB: path.join(profile, 'integration.sqlite') },
    });
  } finally {
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
