import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  WebviewMessageSchema,
  type ExtensionMessage,
  type WebviewMessage,
} from './shared/protocol.js';
import { storage } from './adapters/storage.js';
import { Claude } from './adapters/claude.js';
import { Codex } from './adapters/codex.js';
import { Execution } from './features/execution.js';
import { newTask, newConversation, recover } from './features/tasks.js';
import type { Task } from './domain/session.js';
import { WorkspaceContext } from './presentation/context.js';

interface View {
  panel: vscode.WebviewPanel;
  ready: Promise<void>;
  id?: string;
  root?: string;
}
let close: (() => Promise<void>) | undefined;
export function deactivate() {
  return close?.();
}

export async function activate(context: vscode.ExtensionContext) {
  const roots = () => vscode.workspace.workspaceFolders?.map((f) => f.uri.fsPath) ?? [];
  const views = new Map<string, View>();
  const files = new WorkspaceContext();
  const config = vscode.workspace.getConfiguration('monoflow');
  await mkdir(context.globalStorageUri.fsPath, { recursive: true });
  const db = storage(join(context.globalStorageUri.fsPath, 'sessions.sqlite'));
  const tasks = new Map<string, Task>();
  async function load() {
    const missing = roots().filter((root) => ![...tasks.values()].some((t) => t.root === root));
    for (const task of await db.list(missing)) tasks.set(task.id, recover(task));
  }
  await load();
  let timer: NodeJS.Timeout | undefined;
  function refresh() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      for (const [key, view] of views) if (view.panel.visible) snapshot(key, view);
    }, 60);
  }
  const drafts = new Map<string, NodeJS.Timeout>();
  function queueDraft(task: Task) {
    clearTimeout(drafts.get(task.id));
    drafts.set(
      task.id,
      setTimeout(() => {
        void save(task).catch((error) =>
          vscode.window.showErrorMessage('Draft could not be saved. ' + String(error)),
        );
      }, 180),
    );
  }
  const save = (task: Task) => {
    clearTimeout(drafts.get(task.id));
    drafts.delete(task.id);
    task.updated = Date.now();
    return db.save(task);
  };
  const agents = {
    claude: new Claude(config.get('claudeExecutable', 'claude')),
    codex: new Codex(config.get('codexExecutable', 'codex')),
  };
  const execution = new Execution(agents, save, refresh);
  close = async () => {
    clearTimeout(timer);
    await execution.dispose();
    clearTimeout(timer);
    try {
      await Promise.all([...drafts.keys()].map((id) => save(tasks.get(id)!)));
    } finally {
      await db.close();
    }
  };
  function snapshot(key: string, view: View) {
    const available = roots();
    const list = [...tasks.values()]
      .filter((t) => available.includes(t.root) && (!key || t.id === key))
      .sort((a, b) => b.updated - a.updated);
    const payload: ExtensionMessage = {
      type: 'snapshot',
      tasks: list.map((task) => ({
        ...task,
        conversations: task.conversations.map((c) =>
          key && (view.id ?? task.conversations[0].id) === c.id
            ? c
            : { ...c, entries: [], approvals: [], draft: { text: '', attachments: [] } },
        ),
      })),
      roots: available,
      taskId: key || undefined,
      id: view.id,
      root: view.root,
    };
    void view.panel.webview.postMessage(payload);
  }
  function get(id: string) {
    const task = tasks.get(id);
    if (!task || !roots().includes(task.root))
      throw Error('Reopen the workspace folder for this task.');
    return task;
  }
  async function handle(
    m: Exclude<WebviewMessage, { type: 'ready' | 'connected' }>,
    reply: (m: ExtensionMessage) => void,
  ) {
    switch (m.type) {
      case 'models': {
        if (!roots().includes(m.root)) throw Error('Choose an open folder.');
        const models = await agents[m.provider].models(m.root);
        return reply({ type: 'models', provider: m.provider, models });
      }
      case 'files':
      case 'file':
      case 'attach':
      case 'link':
        return files.handle(m, reply);
      case 'open':
        return open(get(m.taskId), m.id);
      case 'create': {
        if (!roots().includes(m.root)) throw Error('Choose an open workspace folder.');
        const task = newTask(m);
        tasks.set(task.id, task);
        open(task, task.conversations[0].id);
        return execution.start(task, task.conversations[0]);
      }
    }
    const task = get(m.taskId);
    if (m.type === 'add') {
      const c = newConversation(m);
      task.conversations.push(c);
      open(task, c.id);
      return execution.start(task, c);
    }
    const c = task.conversations.find((c) => c.id === m.id);
    if (!c) throw Error('Unknown conversation');
    if (m.type === 'answer') return execution.answer(c.id, m.approvalId, m.allow);
    if (m.type === 'stop') return execution.stop(c.id);
    const active = c.status === 'running' || c.status === 'waiting';
    if (active && m.type === 'send') throw Error('Wait for this turn or stop it first.');
    c.draft = m.draft;
    if (!active) c.settings = m.settings;
    if (m.type === 'save') return queueDraft(task);
    return execution.start(task, c);
  }
  function open(task?: Task, id?: string, root?: string) {
    const key = task?.id ?? '';
    const existing = views.get(key);
    if (existing) {
      existing.id = id;
      existing.root = root;
      existing.panel.reveal();
      snapshot(key, existing);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      'monoflow.editor',
      'Monoflow: ' + (task?.title ?? 'Workspace'),
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'dist')],
      },
    );
    let connected!: () => void;
    const view = {
      panel,
      id,
      root,
      ready: new Promise<void>((resolve) => {
        connected = resolve;
      }),
    };
    views.set(key, view);
    const reply = (m: ExtensionMessage) => {
      void panel.webview.postMessage(m);
    };
    const receive = panel.webview.onDidReceiveMessage((value: unknown) => {
      const parsed = WebviewMessageSchema.safeParse(value);
      if (!parsed.success) return;
      const m = parsed.data;
      if (m.type === 'ready') {
        reply({ type: 'acknowledge', version: 1 });
        snapshot(key, view);
      } else if (m.type === 'connected') connected();
      else void handle(m, reply).catch((error) => reply({ type: 'error', text: String(error) }));
    });
    panel.onDidDispose(() => {
      views.delete(key);
      receive.dispose();
    });
    panel.webview.html = renderHtml(panel.webview, context.extensionUri);
  }
  const change = new vscode.EventEmitter<vscode.TreeItem | undefined>();
  const tree = vscode.window.createTreeView('monoflow.tasks', {
    treeDataProvider: {
      onDidChangeTreeData: change.event,
      getTreeItem: (item) => item,
      getChildren: (parent) => {
        if (!parent) {
          const home = new vscode.TreeItem('Workspace');
          home.iconPath = new vscode.ThemeIcon('home');
          home.command = { command: 'monoflow.openPanel', title: 'Open workspace' };
          return [
            home,
            new vscode.TreeItem('Repositories', vscode.TreeItemCollapsibleState.Expanded),
          ];
        }
        return roots().map((root) => {
          const item = new vscode.TreeItem(basename(root));
          item.tooltip = root;
          item.iconPath = new vscode.ThemeIcon('repo');
          item.command = { command: 'monoflow.openPanel', title: 'Open folder', arguments: [root] };
          return item;
        });
      },
    },
  });
  context.subscriptions.push(
    tree,
    change,
    files,
    vscode.commands.registerCommand('monoflow.openPanel', (root?: string) =>
      open(undefined, undefined, typeof root === 'string' ? root : undefined),
    ),
    vscode.workspace.onDidChangeWorkspaceFolders(async () => {
      await load();
      change.fire(undefined);
      refresh();
    }),
  );
  return {
    tree,
    get panel() {
      return views.get('')?.panel;
    },
    get ready() {
      return views.get('')?.ready;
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
