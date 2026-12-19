import * as vscode from 'vscode';
import { realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { ExtensionMessage, WebviewMessage } from '../shared/protocol.js';

const MAX_TEXT = 200_000;
type ContextMessage = Extract<WebviewMessage, { type: 'attach' | 'file' | 'files' | 'link' }>;

export class WorkspaceContext implements vscode.Disposable {
  private readonly disposables: vscode.Disposable[] = [];
  private last = vscode.window.activeTextEditor;
  constructor() {
    this.disposables.push(
      vscode.window.onDidChangeActiveTextEditor((e) => {
        if (e) this.last = e;
      }),
    );
  }
  dispose(): void {
    for (const item of this.disposables) item.dispose();
  }

  async handle(message: ContextMessage, reply: (m: ExtensionMessage) => void): Promise<void> {
    try {
      if (message.type === 'link') {
        const url = new URL(message.url);
        if (!['http:', 'https:'].includes(url.protocol))
          throw new Error('Only HTTP and HTTPS links can be opened');
        await vscode.env.openExternal(vscode.Uri.parse(url.toString()));
        return;
      }
      const folder = vscode.workspace.workspaceFolders?.find(
        (item) => resolve(item.uri.fsPath) === resolve(message.root),
      );
      if (!folder) throw new Error('Workspace folder is not open');
      const root = await realpath(folder.uri.fsPath);
      if (message.type === 'files') {
        const paths = await this.search(folder, message.query);
        reply({ type: 'files', root: folder.uri.fsPath, query: message.query, paths });
      } else if (message.type === 'attach') {
        const editor = vscode.window.activeTextEditor ?? this.last;
        if (
          message.selection &&
          (!editor ||
            editor.selection.isEmpty ||
            editor.document.isClosed ||
            !(await this.inside(root, editor.document.uri.fsPath)))
        )
          throw Error('Select code in a file from this workspace first.');
        if (
          editor &&
          !editor.document.isClosed &&
          editor.document.uri.scheme === 'file' &&
          (await this.inside(root, editor.document.uri.fsPath))
        ) {
          const text = message.selection
            ? editor.document.getText(editor.selection)
            : editor.document.getText();
          if (text.length > MAX_TEXT)
            throw Error('File exceeds 200,000 characters. Attach a selection instead.');
          const path = relative(folder.uri.fsPath, editor.document.uri.fsPath);
          reply({
            type: 'attached',
            root: folder.uri.fsPath,
            attachment: {
              path,
              text,
              ...(message.selection ? { line: editor.selection.start.line + 1 } : {}),
            },
          });
        } else {
          const selected = await vscode.window.showOpenDialog({
            canSelectMany: false,
            openLabel: 'Attach file',
            defaultUri: folder.uri,
          });
          if (selected?.[0]) await this.attachFile(root, folder, selected[0], reply);
        }
      } else {
        const target = resolve(root, message.path);
        if (!(await this.inside(root, target))) throw new Error('File is outside the workspace');
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(target));
        const editor = await vscode.window.showTextDocument(doc, { preview: true });
        if (message.line && message.line > 0) {
          const pos = new vscode.Position(Math.min(message.line - 1, doc.lineCount - 1), 0);
          editor.selection = new vscode.Selection(pos, pos);
          editor.revealRange(new vscode.Range(pos, pos));
        }
      }
    } catch (error) {
      reply({ type: 'error', text: error instanceof Error ? error.message : String(error) });
    }
  }

  private async search(folder: vscode.WorkspaceFolder, query: string): Promise<string[]> {
    const needle = query.replace(/^@/, '').toLowerCase();
    const files = await vscode.workspace.findFiles(
      new vscode.RelativePattern(folder, '**/*'),
      '**/{.git,node_modules,dist}/**',
      needle ? undefined : 100,
    );
    const paths = files.map((uri) => vscode.workspace.asRelativePath(uri, false));
    return paths.filter((path) => path.toLowerCase().includes(needle)).slice(0, 100);
  }

  private async attachFile(
    root: string,
    folder: vscode.WorkspaceFolder,
    uri: vscode.Uri,
    reply: (m: ExtensionMessage) => void,
  ): Promise<void> {
    if (uri.scheme !== 'file' || !(await this.inside(root, uri.fsPath)))
      throw new Error('File is outside the workspace');
    const doc = await vscode.workspace.openTextDocument(uri);
    const text = doc.getText();
    if (text.length > MAX_TEXT)
      throw Error('File exceeds 200,000 characters. Attach a selection instead.');
    reply({
      type: 'attached',
      root: folder.uri.fsPath,
      attachment: { path: relative(root, uri.fsPath), text },
    });
  }

  private async inside(root: string, file: string): Promise<boolean> {
    try {
      const actual = await realpath(file);
      const rel = relative(root, actual);
      return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
    } catch {
      return false;
    }
  }
}
