import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  WebviewMessageSchema,
  type ExtensionMessage,
  type WebviewMessage,
} from './shared/protocol.js';
import { discoverRepositories } from './adapters/repositories.js';
import { storage } from './adapters/storage.js';
import { Claude } from './adapters/claude.js';
import { Codex } from './adapters/codex.js';
import { resolveCodexExecutable } from './adapters/codexExecutable.js';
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
  let repositories: string[] = [];
  let taskRoots = new Set<string>();
  const views = new Map<string, View>();
  const files = new WorkspaceContext((root) => taskRoots.has(root));
  const config = vscode.workspace.getConfiguration('monoflow');
  await mkdir(context.globalStorageUri.fsPath, { recursive: true });
  const database = storage(join(context.globalStorageUri.fsPath, 'sessions.sqlite'));
  const tasks = new Map<string, Task>();

  async function loadRepositories() {
    const folders = getWorkspaceRoots();
    const discovered = await discoverRepositories(folders);
    // Keep tasks created against a parent folder before repository discovery accessible.
    const availableRoots = new Set([...folders, ...discovered]);
    const loadedRoots = new Set([...tasks.values()].map((task) => task.root));
    const missingRoots = [...availableRoots].filter((root) => !loadedRoots.has(root));

    const restoredTasks = await database.list(missingRoots);
    for (const task of restoredTasks) tasks.set(task.id, recover(task));

    repositories = discovered;
    taskRoots = availableRoots;
  }

  await loadRepositories();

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
    return database.save(task);
  };

  const codexExecutable = await resolveCodexExecutable(
    config.get('codexExecutable', ''),
    vscode.extensions.getExtension('openai.chatgpt')?.extensionPath,
  );

  const agents = {
    claude: new Claude(config.get('claudeExecutable', 'claude')),
    codex: new Codex(codexExecutable),
  };
  const execution = new Execution(agents, save, refresh);
  close = async () => {
    clearTimeout(timer);
    await execution.dispose();
    clearTimeout(timer);
    try {
      const pendingDrafts = [...drafts.keys()]
        .map((taskId) => tasks.get(taskId))
        .filter((task): task is Task => !!task);
      await Promise.all(pendingDrafts.map(save));
    } finally {
      await database.close();
    }
  };
  function snapshot(key: string, view: View) {
    const list = [...tasks.values()]
      .filter((task) => taskRoots.has(task.root) && (!key || task.id === key))
      .sort((firstTask, secondTask) => secondTask.updated - firstTask.updated);
    const payload: ExtensionMessage = {
      type: 'snapshot',
      tasks: list.map((task) => projectTask(task, key, view.id)),
      roots: repositories,
      taskId: key || undefined,
      id: view.id,
      root: view.root,
    };
    void view.panel.webview.postMessage(payload);
  }
  function projectTask(task: Task, taskId: string, selectedConversationId?: string): Task {
    const visibleConversationId = selectedConversationId ?? task.conversations[0].id;
    return {
      ...task,
      conversations: task.conversations.map((conversation) =>
        shouldIncludeConversationDetails(taskId, visibleConversationId, conversation.id)
          ? conversation
          : omitConversationDetails(conversation),
      ),
    };
  }

  function shouldIncludeConversationDetails(
    taskId: string,
    visibleConversationId: string,
    conversationId: string,
  ) {
    return taskId !== '' && visibleConversationId === conversationId;
  }

  function omitConversationDetails(conversation: Task['conversations'][number]) {
    return { ...conversation, entries: [], approvals: [], draft: { text: '', attachments: [] } };
  }

  function getTask(id: string) {
    const task = tasks.get(id);
    if (!task || !taskRoots.has(task.root))
      throw Error('Reopen the workspace folder for this task.');
    return task;
  }
  async function handleWebviewMessage(
    message: Exclude<WebviewMessage, { type: 'ready' | 'connected' }>,
    reply: (message: ExtensionMessage) => void,
  ) {
    switch (message.type) {
      case 'models': {
        if (!taskRoots.has(message.root)) throw Error('Choose an open folder.');
        const models = await agents[message.provider].models(message.root);
        return reply({ type: 'models', provider: message.provider, root: message.root, models });
      }
      case 'files':
      case 'file':
      case 'attach':
      case 'link':
        return files.handle(message, reply);
      case 'open':
        return openTask(getTask(message.taskId), message.id);
      case 'create': {
        if (!repositories.includes(message.root)) throw Error('Choose an available repository.');
        const task = newTask(message);
        tasks.set(task.id, task);
        openTask(task, task.conversations[0].id);
        return execution.start(task, task.conversations[0]);
      }
    }
    const task = getTask(message.taskId);
    if (message.type === 'add') {
      const conversation = newConversation(message);
      task.conversations.push(conversation);
      openTask(task, conversation.id);
      return execution.start(task, conversation);
    }
    return handleConversationAction(message, task);
  }
  async function handleConversationAction(
    message: Exclude<
      WebviewMessage,
      {
        type:
          | 'ready'
          | 'connected'
          | 'models'
          | 'files'
          | 'file'
          | 'attach'
          | 'link'
          | 'open'
          | 'create'
          | 'add';
      }
    >,
    task: Task,
  ) {
    const conversation = task.conversations.find((item) => item.id === message.id);
    if (!conversation) throw Error('Unknown conversation');

    if (message.type === 'answer')
      return execution.answer(conversation.id, message.approvalId, message.allow);
    if (message.type === 'stop') return execution.stop(conversation.id);

    const active = conversation.status === 'running' || conversation.status === 'waiting';
    if (active && message.type === 'send') throw Error('Wait for this turn or stop it first.');

    conversation.draft = message.draft;
    if (!active) conversation.settings = message.settings;
    if (message.type === 'save') return queueDraft(task);

    return execution.start(task, conversation);
  }

  function openTask(task?: Task, id?: string, root?: string) {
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
    const reply = (message: ExtensionMessage) => {
      void panel.webview.postMessage(message);
    };
    const receive = panel.webview.onDidReceiveMessage((value: unknown) => {
      const parsedMessage = WebviewMessageSchema.safeParse(value);
      if (!parsedMessage.success) return;

      const message = parsedMessage.data;
      if (message.type === 'ready') {
        reply({ type: 'acknowledge', version: 1 });
        snapshot(key, view);
      } else if (message.type === 'connected') {
        connected();
      } else {
        void handleWebviewMessage(message, reply).catch((error) =>
          reply({ type: 'error', text: String(error) }),
        );
      }
    });
    panel.onDidDispose(() => {
      views.delete(key);
      receive.dispose();
    });
    panel.webview.html = renderHtml(panel.webview, context.extensionUri);
  }
  const change = new vscode.EventEmitter<vscode.TreeItem | undefined>();
  const tree = createWorkspaceTree(() => repositories, change);
  let pendingRefresh = Promise.resolve();

  async function refreshRepositories() {
    await loadRepositories();

    const dashboard = views.get('');
    if (dashboard?.root && !repositories.includes(dashboard.root)) dashboard.root = undefined;

    change.fire(undefined);
    refresh();
  }

  function scheduleRefresh() {
    pendingRefresh = pendingRefresh.then(refreshRepositories).catch((error) => {
      void vscode.window.showErrorMessage('Could not refresh repositories. ' + String(error));
    });

    return pendingRefresh;
  }

  context.subscriptions.push(
    tree,
    change,
    files,
    vscode.commands.registerCommand('monoflow.openPanel', (root?: string) =>
      openTask(
        undefined,
        undefined,
        typeof root === 'string' && repositories.includes(root) ? root : undefined,
      ),
    ),
    vscode.commands.registerCommand('monoflow.refreshRepositories', scheduleRefresh),
    vscode.workspace.onDidChangeWorkspaceFolders(scheduleRefresh),
  );
  return {
    tree,
    get repositories() {
      return [...repositories];
    },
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

function getWorkspaceRoots(): string[] {
  return vscode.workspace.workspaceFolders?.map((folder) => folder.uri.fsPath) ?? [];
}

function createWorkspaceTree(
  roots: () => string[],
  change: vscode.EventEmitter<vscode.TreeItem | undefined>,
): vscode.TreeView<vscode.TreeItem> {
  return vscode.window.createTreeView('monoflow.tasks', {
    treeDataProvider: {
      onDidChangeTreeData: change.event,
      getTreeItem: (treeItem) => treeItem,
      getChildren: (parent) => {
        if (!parent) return createWorkspaceTreeItems();
        return createRepositoryTreeItems(roots());
      },
    },
  });
}

function createWorkspaceTreeItems(): vscode.TreeItem[] {
  const workspaceItem = new vscode.TreeItem('Workspace');
  workspaceItem.iconPath = new vscode.ThemeIcon('home');
  workspaceItem.command = { command: 'monoflow.openPanel', title: 'Open workspace' };

  return [
    workspaceItem,
    new vscode.TreeItem('Repositories', vscode.TreeItemCollapsibleState.Expanded),
  ];
}

function createRepositoryTreeItems(roots: string[]): vscode.TreeItem[] {
  return roots.map((root) => {
    const repositoryItem = new vscode.TreeItem(basename(root));
    repositoryItem.tooltip = root;
    repositoryItem.iconPath = new vscode.ThemeIcon('repo');
    repositoryItem.command = {
      command: 'monoflow.openPanel',
      title: 'Open folder',
      arguments: [root],
    };
    return repositoryItem;
  });
}
