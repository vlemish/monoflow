const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const vscode = require('vscode');

function checkStorage() {
  const db = new DatabaseSync(process.env.MONOFLOW_TEST_DB);
  try {
    db.exec('CREATE TABLE probe (value TEXT)');
    db.prepare('INSERT INTO probe VALUES (?)').run('host-ok');
    assert.equal(db.prepare('SELECT value FROM probe').get().value, 'host-ok');
  } finally {
    db.close();
  }
}

async function measure(name, action) {
  const start = performance.now();
  let timeout;
  try {
    const result = await Promise.race([
      action(),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error(name + ' timed out')), 20000);
      }),
    ]);
    console.log(name, (performance.now() - start).toFixed(1), 'ms');
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

async function roundTripWorker(workerPath, payload) {
  const { Worker } = require('node:worker_threads');
  const { once } = require('node:events');
  const worker = new Worker(workerPath, { workerData: process.env.MONOFLOW_TEST_DB });

  try {
    const message = once(worker, 'message');
    worker.postMessage({ id: 1, value: payload });
    const [response] = await message;
    assert.equal(response.error, undefined);

    const stopped = once(worker, 'exit');
    worker.postMessage({ id: 2, value: null });
    assert.deepEqual(await stopped, [0]);

    return response.data;
  } finally {
    await worker.terminate();
  }
}

exports.run = async () => {
  console.log('VS Code', vscode.version, 'Node', process.version);
  const extension = vscode.extensions.getExtension('monoflow.monoflow');
  assert.ok(extension, 'packaged extension is installed');
  const api = await measure('Activation', () => extension.activate());
  if (process.env.MONOFLOW_EMPTY_WINDOW) {
    await measure('Create without a repository in an empty window', async () => {
      assert.deepEqual(api.repositories, []);
      await vscode.commands.executeCommand('monoflow.newTask');
      assert.ok(api.panel);
      await api.ready;
      const snapshots = [];
      const postMessage = api.panel.webview.postMessage.bind(api.panel.webview);
      api.panel.webview.postMessage = (message) => {
        if (message.type === 'snapshot') snapshots.push(message);
        return postMessage(message);
      };

      await vscode.commands.executeCommand('monoflow.newTask', { id: 'no-repository' });
      assert.equal(snapshots.at(-1).root, 'monoflow:no-repository');
      assert.deepEqual(snapshots.at(-1).roots, []);
      api.panel.dispose();
    });
    return;
  }

  await measure('Discover Git repositories in a parent workspace', async () => {
    const { mkdir, writeFile } = require('node:fs/promises');
    const { join } = require('node:path');
    const parent = vscode.workspace.workspaceFolders[0].uri.fsPath;
    assert.deepEqual(api.repositories, [parent]);

    const repository = join(parent, 'api');
    const worktree = join(parent, 'web');
    await mkdir(join(repository, '.git'), { recursive: true });
    await mkdir(worktree);
    await writeFile(join(worktree, '.git'), 'gitdir: ../api/.git/worktrees/web');

    await vscode.commands.executeCommand('monoflow.refreshRepositories');
    assert.deepEqual(api.repositories, [repository, worktree]);
  });

  await measure('Show Tasks', async () => {
    await vscode.commands.executeCommand('workbench.view.extension.monoflow');
    while (!api.tree.visible) await new Promise((resolve) => setTimeout(resolve, 50));
  });
  for (const label of ['Open panel', 'Recreate panel']) {
    await measure(label, async () => {
      await vscode.commands.executeCommand('monoflow.openPanel');
      assert.ok(api.panel);
      assert.ok(api.ready instanceof Promise);
      await api.ready;
    });
    api.panel.dispose();
    assert.equal(api.panel, undefined);
  }
  await measure('Open New Task globally and from a repository', async () => {
    await vscode.commands.executeCommand('monoflow.newTask');
    const panel = api.panel;
    assert.ok(panel);
    await api.ready;

    const snapshots = [];
    const postMessage = panel.webview.postMessage.bind(panel.webview);
    panel.webview.postMessage = (message) => {
      if (message.type === 'snapshot') snapshots.push(message);
      return postMessage(message);
    };
    const root = api.repositories[1];
    await vscode.commands.executeCommand('monoflow.newTask', {
      resourceUri: vscode.Uri.file(root),
    });
    assert.equal(api.panel, panel);
    assert.equal(snapshots.at(-1).root, root);
    assert.ok(snapshots.at(-1).createRequest);

    await vscode.commands.executeCommand('monoflow.newTask');
    assert.equal(snapshots.at(-1).root, undefined);
    assert.ok(snapshots.at(-1).createRequest > snapshots.at(-2).createRequest);
    panel.dispose();
  });

  await measure('Restore conversation from packaged worker', async () => {
    const workerPath = require('node:path').join(
      extension.extensionPath,
      'dist',
      'catalog.worker.js',
    );
    const root = vscode.workspace.workspaceFolders[0].uri.fsPath;
    const task = {
      id: 'task',
      title: 'Restore',
      references: ['RFC-7'],
      root,
      updated: 1,
      conversations: [
        {
          id: 'conversation',
          title: 'Prompt',
          provider: 'codex',
          sessionId: 'native',
          settings: { model: '', permission: 'default' },
          draft: { text: 'draft', attachments: [] },
          entries: [{ turn: '1', text: 'result', kind: 'assistant' }],
          approvals: [],
          status: 'idle',
        },
      ],
    };

    await roundTripWorker(workerPath, task);
    assert.deepEqual(await roundTripWorker(workerPath, [root]), [task]);
  });
  checkStorage();
  console.log('SQLite read/write passed');
};
