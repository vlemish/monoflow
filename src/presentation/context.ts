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

  async handle(message: ContextMessage, reply: (message: ExtensionMessage) => void): Promise<void> {
    try {
      if (message.type === 'link') {
        await this.openLink(message.url);
        return;
      }

      const folder = this.findWorkspaceFolder(message.root);
      if (!folder) throw new Error('Workspace folder is not open');
      const canonicalRoot = await realpath(folder.uri.fsPath);

      if (message.type === 'files') {
        await this.replyWithFiles(folder, message.query, reply);
        return;
      }

      if (message.type === 'attach') {
        await this.attachCurrentEditorOrChooseFile(message.selection, canonicalRoot, folder, reply);
        return;
      }

      await this.openWorkspaceFile(canonicalRoot, message.path, message.line);
    } catch (error) {
      reply({ type: 'error', text: error instanceof Error ? error.message : String(error) });
    }
  }

  private async openLink(value: string): Promise<void> {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new Error('Only HTTP and HTTPS links can be opened');
    }

    await vscode.env.openExternal(vscode.Uri.parse(url.toString()));
  }

  private findWorkspaceFolder(rootPath: string): vscode.WorkspaceFolder | undefined {
    return vscode.workspace.workspaceFolders?.find(
      (folder) => resolve(folder.uri.fsPath) === resolve(rootPath),
    );
  }

  private async replyWithFiles(
    folder: vscode.WorkspaceFolder,
    query: string,
    reply: (message: ExtensionMessage) => void,
  ): Promise<void> {
    const paths = await this.search(folder, query);
    reply({ type: 'files', root: folder.uri.fsPath, query, paths });
  }

  private async attachCurrentEditorOrChooseFile(
    selectionOnly: boolean,
    canonicalRoot: string,
    folder: vscode.WorkspaceFolder,
    reply: (message: ExtensionMessage) => void,
  ): Promise<void> {
    const editor = this.getCurrentEditor();
    const validEditor = await this.isEditorInWorkspace(editor, canonicalRoot);

    if (selectionOnly && (!editor || editor.selection.isEmpty || !validEditor)) {
      throw new Error('Select code in a file from this workspace first.');
    }

    if (editor && validEditor) {
      await this.attachEditorContent(editor, selectionOnly, folder, reply);
      return;
    }

    await this.chooseAndAttachFile(canonicalRoot, folder, reply);
  }

  private getCurrentEditor(): vscode.TextEditor | undefined {
    return vscode.window.activeTextEditor ?? this.last;
  }

  private async isEditorInWorkspace(
    editor: vscode.TextEditor | undefined,
    canonicalRoot: string,
  ): Promise<boolean> {
    if (!editor || editor.document.isClosed || editor.document.uri.scheme !== 'file') return false;
    return this.inside(canonicalRoot, editor.document.uri.fsPath);
  }

  private async attachEditorContent(
    editor: vscode.TextEditor,
    selectionOnly: boolean,
    folder: vscode.WorkspaceFolder,
    reply: (message: ExtensionMessage) => void,
  ): Promise<void> {
    const text = selectionOnly
      ? editor.document.getText(editor.selection)
      : editor.document.getText();
    if (text.length > MAX_TEXT) {
      throw new Error('File exceeds 200,000 characters. Attach a selection instead.');
    }

    const path = relative(folder.uri.fsPath, editor.document.uri.fsPath);
    reply({
      type: 'attached',
      root: folder.uri.fsPath,
      attachment: {
        path,
        text,
        ...(selectionOnly ? { line: editor.selection.start.line + 1 } : {}),
      },
    });
  }

  private async chooseAndAttachFile(
    canonicalRoot: string,
    folder: vscode.WorkspaceFolder,
    reply: (message: ExtensionMessage) => void,
  ): Promise<void> {
    const selectedFiles = await vscode.window.showOpenDialog({
      canSelectMany: false,
      openLabel: 'Attach file',
      defaultUri: folder.uri,
    });

    const selectedFile = selectedFiles?.[0];
    if (selectedFile) await this.attachFile(canonicalRoot, folder, selectedFile, reply);
  }

  private async openWorkspaceFile(
    canonicalRoot: string,
    filePath: string,
    line?: number,
  ): Promise<void> {
    const targetPath = resolve(canonicalRoot, filePath);
    if (!(await this.inside(canonicalRoot, targetPath))) {
      throw new Error('File is outside the workspace');
    }

    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(targetPath));
    const editor = await vscode.window.showTextDocument(document, { preview: true });
    if (!line || line <= 0) return;

    const position = new vscode.Position(Math.min(line - 1, document.lineCount - 1), 0);
    editor.selection = new vscode.Selection(position, position);
    editor.revealRange(new vscode.Range(position, position));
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
