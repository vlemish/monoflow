import { it, expect, vi } from 'vitest';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp, rm, symlink, writeFile, mkdir } from 'node:fs/promises';
import { WorkspaceContext } from './context.js';
import * as vscode from 'vscode';

vi.mock('vscode', () => ({
  window: { onDidChangeActiveTextEditor: () => ({ dispose() {} }) },
  workspace: { workspaceFolders: [{ uri: { fsPath: '' } }], openTextDocument: vi.fn() },
  env: { openExternal: vi.fn() },
}));
it('rejects external file paths and links through workspace symlinks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mono-context-'));
  const root = join(dir, 'repo');
  const reply = vi.fn();
  const files = new WorkspaceContext();
  try {
    await mkdir(root);
    await writeFile(join(dir, 'hidden'), 'private');
    await symlink(dir, join(root, 'escape'), 'junction');
    Object.assign(vscode.workspace.workspaceFolders![0].uri, { fsPath: root });
    for (const path of ['../hidden', 'escape/hidden', join(dir, 'hidden')]) {
      await files.handle({ type: 'file', path, root }, reply);
      expect(reply).toHaveBeenLastCalledWith({
        type: 'error',
        text: 'File is outside the workspace',
      });
    }
    expect(vscode.workspace.openTextDocument).not.toHaveBeenCalled();
    await files.handle({ type: 'link', url: 'command:example' }, reply);
    expect(vscode.env.openExternal).not.toHaveBeenCalled();
  } finally {
    files.dispose();
    await rm(dir, { recursive: true, force: true });
  }
});
