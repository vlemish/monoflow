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

exports.run = async () => {
  console.log('VS Code', vscode.version, 'Node', process.version);
  const extension = vscode.extensions.getExtension('monoflow.monoflow');
  assert.ok(extension, 'packaged extension is installed');
  const api = await measure('Activation', () => extension.activate());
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
  checkStorage();
  console.log('SQLite read/write passed');
};
