import { it, expect, vi } from 'vitest';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp, rm, symlink, writeFile, mkdir } from 'node:fs/promises';
import { NO_REPOSITORY } from '../domain/session.constants.js';
import { WorkspaceContext } from './context.js';
import * as vscode from 'vscode';

vi.mock('vscode', () => ({
  Uri: { file: (fsPath: string) => ({ fsPath }) },
  window: { showOpenDialog: vi.fn(), onDidChangeActiveTextEditor: () => ({ dispose() {} }) },
  RelativePattern: class {
    constructor(
      public baseUri: { fsPath: string },
      public pattern: string,
    ) {}
  },
  workspace: { findFiles: vi.fn(), openTextDocument: vi.fn() },
  env: { openExternal: vi.fn() },
}));
it('rejects external file paths and links through workspace symlinks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mono-context-'));
  const root = join(dir, 'repo');
  const reply = vi.fn();
  const files = new WorkspaceContext((path) => path === root);
  try {
    await mkdir(root);
    await writeFile(join(dir, 'hidden'), 'private');
    await symlink(dir, join(root, 'escape'), 'junction');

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

it('searches from the selected repository and returns paths relative to it', async () => {
  const parent = await mkdtemp(join(tmpdir(), 'monoflow-search-'));
  const root = join(parent, 'repo');
  const context = new WorkspaceContext((path) => path === root);
  const reply = vi.fn();

  try {
    await mkdir(root);
    vi.mocked(vscode.workspace.findFiles).mockResolvedValue([
      vscode.Uri.file(join(root, 'src', 'index.ts')),
    ]);

    await context.handle({ type: 'files', root, query: 'index' }, reply);

    expect(vscode.workspace.findFiles).toHaveBeenCalledWith(
      expect.objectContaining({ baseUri: { fsPath: root } }),
      expect.any(String),
      undefined,
    );
    expect(reply).toHaveBeenCalledWith({
      type: 'files',
      root,
      query: 'index',
      paths: ['src/index.ts'],
    });

    await context.handle({ type: 'files', root: parent, query: '' }, reply);
    expect(reply).toHaveBeenLastCalledWith({ type: 'error', text: 'Repository is not open' });
  } finally {
    context.dispose();
    await rm(parent, { recursive: true, force: true });
  }
});

it('requires an explicit file choice without a repository and blocks workspace browsing', async () => {
  const context = new WorkspaceContext(() => true);
  const reply = vi.fn();
  const root = NO_REPOSITORY;
  const file = { scheme: 'file', fsPath: join(tmpdir(), 'example.txt') } as vscode.Uri;
  vi.mocked(vscode.window.showOpenDialog).mockResolvedValue([file]);
  vi.mocked(vscode.workspace.openTextDocument).mockResolvedValue({
    getText: () => 'excerpt',
  } as vscode.TextDocument);

  await context.handle({ type: 'attach', root, selection: false }, reply);
  expect(reply).toHaveBeenCalledWith({
    type: 'attached',
    root,
    attachment: { path: 'example.txt', text: 'excerpt' },
  });

  await context.handle({ type: 'files', root, query: '' }, reply);
  expect(reply).toHaveBeenLastCalledWith({ type: 'error', text: 'No repository is selected.' });
  context.dispose();
});
