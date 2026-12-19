import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { WebviewMessageSchema, type ExtensionMessage } from './shared/protocol.js';

export function activate(context: vscode.ExtensionContext) {
  const tree = vscode.window.createTreeView<vscode.TreeItem>('monoflow.tasks', {
    treeDataProvider: { getTreeItem: (item) => item, getChildren: () => [] },
  });
  let panel: vscode.WebviewPanel | undefined;
  let ready: Promise<void> | undefined;

  function openPanel() {
    if (panel) {
      panel.reveal();
      return;
    }
    const created = vscode.window.createWebviewPanel(
      'monoflow.editor',
      'Monoflow',
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'dist')],
      },
    );
    panel = created;
    ready = new Promise<void>((resolve) => {
      const receive = created.webview.onDidReceiveMessage((value: unknown) => {
        const message = WebviewMessageSchema.safeParse(value);
        if (!message.success) return;
        if (message.data.type === 'ready') {
          void created.webview.postMessage({
            type: 'acknowledge',
            version: 1,
          } satisfies ExtensionMessage);
        } else {
          resolve();
        }
      });
      created.onDidDispose(() => {
        receive.dispose();
        panel = undefined;
        ready = undefined;
      });
    });
    created.webview.html = renderHtml(created.webview, context.extensionUri);
  }

  context.subscriptions.push(
    tree,
    vscode.commands.registerCommand('monoflow.openPanel', openPanel),
    { dispose: () => panel?.dispose() },
  );
  return {
    tree,
    get panel() {
      return panel;
    },
    get ready() {
      return ready;
    },
  };
}

function renderHtml(webview: vscode.Webview, extensionUri: vscode.Uri): string {
  const asset = (file: string) =>
    webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', file));
  const nonce = randomBytes(18).toString('base64url');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
  <link rel="stylesheet" href="${asset('webview.css')}">
  <title>Monoflow</title>
</head>
<body>
  <div id="app"></div>
  <script nonce="${nonce}" src="${asset('webview.js')}"></script>
</body>
</html>`;
}
