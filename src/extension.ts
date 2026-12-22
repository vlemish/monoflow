import * as vscode from 'vscode';
import { changeChildren } from './presentation/changesTree.js';
import { registerTaskDiff } from './presentation/taskDiff.js';
import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  WebviewMessageSchema,
  type ExtensionMessage,
  type WebviewMessage,
} from './shared/protocol.js';
import { RepositoryPreferences } from './adapters/repositoryPreferences.js';
import { discoverWorkspaceRepositories } from './adapters/repositories.js';
import { NO_REPOSITORY } from './domain/session.constants.js';
import { prepareTaskDirectory } from './adapters/taskDirectory.js';
import { storage } from './adapters/storage.js';
import { Claude } from './adapters/claude.js';
import { Codex } from './adapters/codex.js';
import { providerAvailability } from './adapters/providerAvailability.js';
import { resolveCodexExecutable } from './adapters/codexExecutable.js';
import { captureBaseline } from './adapters/gitBaseline.js';
import { createRunGuard } from './features/runGuard.js';
import { notifyInput } from './features/inputNotification.js';
import { Execution } from './features/execution.js';
import { newTask, newConversation, recover, updateTask } from './features/tasks.js';
import { readGitOptions, validateGitContext } from './adapters/gitContext.js';
import { checkSelection, sameCheckout, withGitContext } from './features/taskGit.js';
import type { Conversation, GitContext, Task } from './domain/session.js';
import { workspaceChildren } from './presentation/workspaceTree.js';
import { WorkspaceContext } from './presentation/context.js';

interface View {
  panel: vscode.WebviewPanel;
  ready: Promise<void>;
  id?: string;
  root?: string;
  createRequest?: number;
}

let close: (() => Promise<void>) | undefined;

export function deactivate() {
  return close?.();
}

export async function activate(context: vscode.ExtensionContext) {
  const preferences = new RepositoryPreferences(context.workspaceState);
  let repositories: string[] = [];
  let taskRoots = new Set<string>();
  const views = new Map<string, View>();
  const linkedRoots = new Map<string, string[]>();

  function availableDirectory(root: string) {
    return (
      taskRoots.has(root) ||
      repositories.some((repository) => linkedRoots.get(repository)?.includes(root))
    );
  }

  const files = new WorkspaceContext(availableDirectory);
  const config = vscode.workspace.getConfiguration('monoflow');
  await mkdir(context.globalStorageUri.fsPath, { recursive: true });
  const database = storage(join(context.globalStorageUri.fsPath, 'sessions.sqlite'));
  const tasks = new Map<string, Task>();

  async function loadRepositories() {
    const folders = getWorkspaceRoots();
    const discovered = await discoverWorkspaceRepositories(folders);
    const roots = discovered.map(({ root }) => root);
    // Keep tasks created against a parent folder before repository discovery accessible.
    const availableRoots = new Set([NO_REPOSITORY, ...folders, ...roots]);
    const catalogRoots = new Set([
      ...availableRoots,
      ...discovered.map(({ repositoryRoot }) => repositoryRoot),
    ]);
    const loadedRoots = new Set(
      [...tasks.values()].map((task) => task.git?.repositoryRoot ?? task.root),
    );
    const missingRoots = [...catalogRoots].filter((root) => !loadedRoots.has(root));

    const restoredTasks = await database.list(missingRoots);
    for (const task of restoredTasks) tasks.set(task.id, recover(task));

    linkedRoots.clear();
    preferences.setWorkspace(discovered);
    repositories = roots;
    taskRoots = availableRoots;
  }

  await loadRepositories();

  let timer: NodeJS.Timeout | undefined;
  function refresh(statusChanged = false) {
    if (statusChanged) change.fire(undefined);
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

  const claudeExecutable = config.get('claudeExecutable', 'claude');
  const agents = {
    claude: new Claude(claudeExecutable),
    codex: new Codex(codexExecutable),
  };

  let availability: Awaited<ReturnType<typeof providerAvailability>> | undefined;
  let checkingProviders = false;

  async function refreshProviders() {
    if (checkingProviders) return;
    checkingProviders = true;
    availability = undefined;
    refresh();

    try {
      availability = await providerAvailability({
        codex: codexExecutable,
        claude: claudeExecutable,
      });
    } finally {
      checkingProviders = false;
      refresh();
    }
  }

  function visibleRoot(task: Task) {
    if (taskRoots.has(task.root)) return task.root;
    if (!task.git) return undefined;
    return repositories.find(
      (root) => preferences.repositoryRoot(root) === task.git?.repositoryRoot,
    );
  }

  async function gitOptions(root: string) {
    if (!repositories.includes(root)) throw Error('Choose an available repository.');

    const options = await readGitOptions(root);
    if (repositories.includes(root))
      linkedRoots.set(
        root,
        options.worktrees.map(({ path }) => path),
      );
    return options;
  }

  const prepareDirectory = (taskId?: string) =>
    prepareTaskDirectory(context.globalStorageUri.fsPath, taskId);
  const execution = new Execution(
    agents,
    save,
    refresh,
    async (task) => {
      const root = visibleRoot(task);
      if (!root || !task.git?.worktree)
        throw Error('Choose a Git worktree before running this task.');
      await validateGitContext(root, task.git);
    },
    prepareDirectory,
    (task, conversation, approvalId) => {
      const view = views.get(task.id);
      const selected = view?.id ?? task.conversations[0].id;
      const action = 'Open conversation';
      void notifyInput(task, conversation, approvalId, {
        visible: !!view?.panel.visible && selected === conversation.id,
        prompt: async (message) =>
          (await vscode.window.showInformationMessage(message, action)) === action,
        open: () => openTask(getTask(task.id), conversation.id),
      }).catch((error) => vscode.window.showErrorMessage(String(error)));
    },
  );

  const guard = createRunGuard({
    prepareDirectory,
    async onSharedRun(affected) {
      await Promise.all(
        affected.map(async (task) => {
          if (!task.gitBaseline || task.gitBaseline.shared) return;
          task.gitBaseline.shared = true;
          await save(task);
        }),
      );
      change.fire(undefined);
    },
    async confirmConflict({ path, conflictingTaskTitle, conflictingConversationTitle }) {
      const action = 'Run anyway';
      const choice = await vscode.window.showWarningMessage(
        'Another conversation is using this working directory.',
        {
          modal: true,
          detail:
            conflictingTaskTitle +
            ' · ' +
            conflictingConversationTitle +
            '\n' +
            path +
            '\nConcurrent edits may overwrite each other.',
        },
        action,
      );
      return choice === action;
    },
  });

  const starting = new Set<string>();

  async function startRun(task: Task, conversation: Conversation) {
    const git = task.git;
    const draft = conversation.draft;
    starting.add(conversation.id);
    let dispatched = false;

    try {
      await guard.start(task, conversation, () => {
        if (
          task.archived ||
          task.git !== git ||
          pendingChanges.has(task.id) ||
          draft !== conversation.draft
        )
          throw Error('Task or draft changed. Review it before sending again.');
        dispatched = true;
        return execution.start(task, conversation);
      });
    } finally {
      starting.delete(conversation.id);
      if (!dispatched) {
        const view = views.get(task.id);
        const message: ExtensionMessage = {
          type: 'restoreDraft',
          id: conversation.id,
          draft: conversation.draft,
        };
        void view?.panel.webview.postMessage(message);
        refresh();
        await save(task);
      }
    }
  }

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
      .filter((task) => visibleRoot(task) && (!key || task.id === key))
      .sort((firstTask, secondTask) => secondTask.updated - firstTask.updated);
    const payload: ExtensionMessage = {
      type: 'snapshot',
      tasks: list.map((task) => projectTask(task, key, view.id)),
      roots: repositories,
      preferences: preferences.snapshot(),
      providerAvailability: availability,
      taskId: key || undefined,
      id: view.id,
      root: view.root,
      createRequest: view.createRequest,
    };
    void view.panel.webview.postMessage(payload);
  }
  function projectTask(task: Task, taskId: string, selectedConversationId?: string): Task {
    const visibleConversationId = selectedConversationId ?? task.conversations[0].id;
    return {
      ...task,
      root: visibleRoot(task) ?? task.root,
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
    if (!task || !visibleRoot(task)) throw Error('Reopen the workspace folder for this task.');
    return task;
  }

  const pendingChanges = new Set<string>();

  async function changeTask(taskId: string, type: 'rename' | 'archive' | 'restore') {
    const task = getTask(taskId);
    if (pendingChanges.has(taskId)) throw Error('A task change is already in progress.');

    pendingChanges.add(taskId);
    try {
      if (type === 'rename') {
        const title = await vscode.window.showInputBox({
          title: 'Rename task',
          value: task.title,
          validateInput: (value) => (value.trim() ? undefined : 'Enter a task name.'),
        });
        if (title === undefined) return;
        await persistChange(getTask(taskId), updateTask(task, { type, title }));
      } else {
        await persistChange(task, updateTask(task, { type }));
      }
    } finally {
      pendingChanges.delete(taskId);
    }
  }

  async function changeGit(taskId: string, git: GitContext) {
    const task = getTask(taskId);
    if (pendingChanges.has(taskId)) throw Error('A task change is already in progress.');

    pendingChanges.add(taskId);
    try {
      const options = await gitOptions(visibleRoot(task) ?? task.root);
      checkSelection(git, options);
      const next = withGitContext(task, git);
      if (!sameCheckout(task, git)) {
        next.gitBaseline = await captureBaseline(git);
      }
      await persistChange(task, next);
    } finally {
      pendingChanges.delete(taskId);
    }
  }

  async function persistChange(task: Task, next: Task) {
    const previous = {
      git: task.git,
      gitBaseline: task.gitBaseline,
      title: task.title,
      archived: task.archived,
      updated: task.updated,
    };
    // Active turns and queued drafts hold this task by reference.
    task.git = next.git;
    task.gitBaseline = next.gitBaseline;
    task.title = next.title;
    task.archived = next.archived;
    const pendingDraft = drafts.has(task.id);

    try {
      await save(task);
    } catch (error) {
      Object.assign(task, previous);
      if (pendingDraft) queueDraft(task);
      refresh();
      throw error;
    }

    const view = views.get(task.id);
    if (view) view.panel.title = 'Monoflow: ' + task.title;
    change.fire(undefined);
    refresh();
  }

  function canCreateTask(root: string) {
    return root === NO_REPOSITORY || repositories.includes(root);
  }

  async function handleWebviewMessage(
    message: Exclude<WebviewMessage, { type: 'ready' | 'connected' }>,
    reply: (message: ExtensionMessage) => void,
  ) {
    switch (message.type) {
      case 'refreshProviders':
        return refreshProviders();
      case 'gitOptions': {
        const root = message.root;
        try {
          return reply({ type: 'gitOptions', options: await gitOptions(root) });
        } catch (error) {
          linkedRoots.delete(root);
          return reply({
            type: 'gitOptions',
            options: {
              root,
              repositoryRoot: root,
              branches: [],
              bases: [],
              worktrees: [],
              error: error instanceof Error ? error.message : String(error),
            },
          });
        }
      }
      case 'changeGit':
        return changeGit(message.taskId, message.git);
      case 'savePreferences': {
        const { root, provider, settings } = message;
        await preferences.save(root, { provider, settings });
        refresh();
        return;
      }
      case 'models': {
        if (!availableDirectory(message.root)) throw Error('Choose an open folder.');
        const directory = message.root === NO_REPOSITORY ? await prepareDirectory() : message.root;
        const models = await agents[message.provider].models(directory);
        return reply({ type: 'models', provider: message.provider, root: message.root, models });
      }
      case 'files':
      case 'file':
      case 'attach':
      case 'link':
        return files.handle(message, reply);
      case 'rename':
      case 'archive':
      case 'restore':
        return changeTask(message.taskId, message.type);
      case 'open':
        return openTask(getTask(message.taskId), message.id);
      case 'create': {
        if (!canCreateTask(message.root)) throw Error('Choose an available repository.');
        if (message.root === NO_REPOSITORY) {
          if (message.git) throw Error('Choose a repository to use Git.');
        } else {
          if (!message.git) throw Error('Select a Git context.');
          checkSelection(message.git, await gitOptions(message.root));
        }

        const inspectOnly = message.git && !message.git.worktree;
        const task = newTask(message);
        if (task.git) task.gitBaseline = await captureBaseline(task.git);
        if (inspectOnly) await save(task);
        tasks.set(task.id, task);
        reply({ type: 'created' });
        change.fire(undefined);
        openTask(task, task.conversations[0].id);
        if (!inspectOnly) return startRun(task, task.conversations[0]);
        refresh();
        return;
      }
    }
    const task = getTask(message.taskId);
    if (task.archived) throw Error('Restore this task before editing its conversations.');

    if ((message.type === 'add' || message.type === 'send') && pendingChanges.has(task.id))
      throw Error('Wait for the task change to finish.');

    if (message.type === 'add') {
      const conversation = newConversation(message);
      task.conversations.push(conversation);
      openTask(task, conversation.id);
      return startRun(task, conversation);
    }
    return handleConversationAction(message, task);
  }
  async function handleConversationAction(
    message: Extract<WebviewMessage, { type: 'send' | 'save' | 'stop' | 'answer' }>,
    task: Task,
  ) {
    const conversation = task.conversations.find((item) => item.id === message.id);
    if (!conversation) throw Error('Unknown conversation');

    if (message.type === 'answer')
      return execution.answer(conversation.id, message.approvalId, message.allow);
    if (message.type === 'stop') return execution.stop(conversation.id);

    const active = conversation.status === 'running' || conversation.status === 'waiting';
    if ((active || starting.has(conversation.id)) && message.type === 'send')
      throw Error('Wait for this turn or stop it first.');

    conversation.draft = message.draft;
    if (!active) conversation.settings = message.settings;
    if (message.type === 'save') return queueDraft(task);

    return startRun(task, conversation);
  }

  function openTask(task?: Task, id?: string, root?: string, createRequest?: number) {
    const key = task?.id ?? '';
    const existing = views.get(key);
    if (existing) {
      existing.id = id;
      existing.root = root;
      existing.createRequest = createRequest;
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
      createRequest,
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
        if (!key)
          void refreshProviders().catch((error) => reply({ type: 'error', text: String(error) }));
        snapshot(key, view);
      } else if (message.type === 'connected') {
        connected();
      } else {
        void handleWebviewMessage(message, reply).catch((error) =>
          reply({ type: 'error', text: String(error) }),
        );
      }
    });
    panel.onDidChangeViewState(() => {
      if (!panel.visible) view.createRequest = undefined;
    });
    panel.onDidDispose(() => {
      views.delete(key);
      receive.dispose();
    });
    panel.webview.html = renderHtml(panel.webview, context.extensionUri);
  }
  const change = new vscode.EventEmitter<vscode.TreeItem | undefined>();
  const tree = vscode.window.createTreeView<vscode.TreeItem>('monoflow.tasks', {
    treeDataProvider: {
      onDidChangeTreeData: change.event,
      getTreeItem: (item) => item,
      getChildren: (parent) =>
        (parent && changeChildren(parent, getTask)) ??
        workspaceChildren(
          parent,
          repositories,
          [...tasks.values()].flatMap((task) => {
            const root = visibleRoot(task);
            return root ? [{ ...task, root }] : [];
          }),
          (root) => preferences.repositoryRoot(root),
        ),
    },
  });

  let pendingRefresh = Promise.resolve();

  async function refreshRepositories() {
    await loadRepositories();

    const dashboard = views.get('');
    if (dashboard?.root && !canCreateTask(dashboard.root)) dashboard.root = undefined;

    change.fire(undefined);
    refresh();
  }

  function scheduleRefresh() {
    pendingRefresh = pendingRefresh.then(refreshRepositories).catch((error) => {
      void vscode.window.showErrorMessage('Could not refresh repositories. ' + String(error));
    });

    return pendingRefresh;
  }

  let createRequest = 0;

  function sidebarTaskId(item: vscode.TreeItem) {
    if (!item?.id?.startsWith('task:')) throw Error('Choose a task.');
    return item.id.slice('task:'.length);
  }

  context.subscriptions.push(
    ...registerTaskDiff(getTask),
    vscode.commands.registerCommand('monoflow.newTask', (item: vscode.TreeItem) => {
      const root = item?.id === 'no-repository' ? NO_REPOSITORY : item?.resourceUri?.fsPath;
      if (root && !canCreateTask(root)) throw Error('Choose an available repository.');
      openTask(undefined, undefined, root, ++createRequest);
    }),
    vscode.commands.registerCommand('monoflow.renameTask', (item: vscode.TreeItem) =>
      changeTask(sidebarTaskId(item), 'rename'),
    ),
    vscode.commands.registerCommand('monoflow.archiveTask', (item: vscode.TreeItem) =>
      changeTask(sidebarTaskId(item), 'archive'),
    ),
    vscode.commands.registerCommand('monoflow.restoreTask', (item: vscode.TreeItem) =>
      changeTask(sidebarTaskId(item), 'restore'),
    ),
    tree,
    change,
    files,
    vscode.commands.registerCommand('monoflow.openPanel', (root?: string) =>
      openTask(
        undefined,
        undefined,
        typeof root === 'string' && canCreateTask(root) ? root : undefined,
      ),
    ),
    vscode.commands.registerCommand(
      'monoflow.openTask',
      (taskId: string, conversationId?: string) => {
        const task = getTask(taskId);
        if (
          conversationId !== undefined &&
          !task.conversations.some((conversation) => conversation.id === conversationId)
        ) {
          throw Error('This conversation is no longer available.');
        }

        openTask(task, conversationId ?? views.get(taskId)?.id ?? task.conversations[0].id);
      },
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
