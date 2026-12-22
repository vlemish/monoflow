import { taskStatus } from './taskStatus.js';
import { basename } from 'node:path';
import * as vscode from 'vscode';
import type { Conversation, Task } from '../domain/session.js';
import { NO_REPOSITORY } from '../domain/session.constants.js';

type SidebarTask = Pick<
  Task,
  'id' | 'root' | 'title' | 'updated' | 'archived' | 'conversations' | 'git'
>;

const attentionStatuses = new Set(['waiting', 'failed', 'interrupted']);

export function workspaceChildren(
  parent: vscode.TreeItem | undefined,
  roots: string[],
  tasks: SidebarTask[],
  repositoryRoot: (root: string) => string | undefined = (root) => root,
) {
  if (!parent) return createWorkspaceTreeItems();
  if (parent.id === 'needs-attention') return createNeedsAttentionItems(tasks);
  if (parent.id === 'repositories') return createRepositoryTreeItems(roots, tasks, repositoryRoot);
  if (parent.id === 'no-repository') return createTaskTreeItems(NO_REPOSITORY, tasks);
  if (parent.id === 'archived-tasks') return createArchivedTaskItems(tasks);

  const root = parent.resourceUri?.fsPath;
  if (!root || !roots.includes(root)) return [];

  return createTaskTreeItems(root, tasks);
}

function createWorkspaceTreeItems(): vscode.TreeItem[] {
  const workspaceItem = new vscode.TreeItem('Workspace');
  workspaceItem.iconPath = new vscode.ThemeIcon('home');
  workspaceItem.command = { command: 'monoflow.openPanel', title: 'Open workspace' };

  const needsAttention = new vscode.TreeItem(
    'Needs attention',
    vscode.TreeItemCollapsibleState.Expanded,
  );
  needsAttention.id = 'needs-attention';
  needsAttention.iconPath = new vscode.ThemeIcon('bell');

  const repositories = new vscode.TreeItem(
    'Repositories',
    vscode.TreeItemCollapsibleState.Expanded,
  );
  repositories.id = 'repositories';
  repositories.iconPath = new vscode.ThemeIcon('repo');

  const noRepository = new vscode.TreeItem(
    'No repository',
    vscode.TreeItemCollapsibleState.Collapsed,
  );
  noRepository.id = 'no-repository';
  noRepository.contextValue = 'noRepositoryGroup';
  noRepository.command = {
    command: 'monoflow.openPanel',
    title: 'Open tasks without a repository',
    arguments: [NO_REPOSITORY],
  };

  const archived = new vscode.TreeItem('Archived tasks', vscode.TreeItemCollapsibleState.Collapsed);
  archived.id = 'archived-tasks';
  archived.iconPath = new vscode.ThemeIcon('archive');

  return [workspaceItem, needsAttention, repositories, noRepository, archived];
}

function createNeedsAttentionItems(tasks: SidebarTask[]): vscode.TreeItem[] {
  return tasks
    .filter((task) => !task.archived)
    .flatMap((task) =>
      task.conversations
        .filter((conversation) => attentionStatuses.has(conversation.status))
        .map((conversation) => createConversationItem(task, conversation)),
    );
}

function createConversationItem(task: SidebarTask, conversation: Conversation): vscode.TreeItem {
  const item = new vscode.TreeItem(conversation.title);
  const status = taskStatus([conversation]);
  const context = task.title + ' · ' + repositoryLabel(task);

  item.id = `conversation:${task.id}:${conversation.id}`;
  item.iconPath = new vscode.ThemeIcon(status.icon);
  item.description = context;
  item.tooltip = [conversation.title, context, status.label].join('\n');
  item.accessibilityInformation = { label: [conversation.title, context, status.label].join(', ') };
  item.contextValue = 'conversation';
  item.command = {
    command: 'monoflow.openTask',
    title: 'Open conversation',
    arguments: [task.id, conversation.id],
  };
  return item;
}

function repositoryLabel(task: SidebarTask) {
  return task.root === NO_REPOSITORY ? 'No repository' : basename(task.root);
}

function createRepositoryTreeItems(
  roots: string[],
  tasks: SidebarTask[],
  repositoryRoot: (root: string) => string | undefined,
): vscode.TreeItem[] {
  return roots.map((root) => {
    const hasTasks = tasks.some((task) => task.root === root && !task.archived);
    const repositoryItem = new vscode.TreeItem(
      basename(root),
      hasTasks ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None,
    );
    repositoryItem.id = 'repository:' + root;
    repositoryItem.resourceUri = vscode.Uri.file(root);
    repositoryItem.tooltip = root;
    const mainRoot = repositoryRoot(root);
    const linked = mainRoot && mainRoot !== root;
    if (linked) {
      repositoryItem.description = 'Worktree of ' + basename(mainRoot);
      repositoryItem.tooltip = root + '\nMain repository: ' + mainRoot;
    }
    repositoryItem.iconPath = new vscode.ThemeIcon(linked ? 'git-branch' : 'repo');
    repositoryItem.contextValue = 'repository';
    repositoryItem.command = {
      command: 'monoflow.openPanel',
      title: 'Open folder',
      arguments: [root],
    };
    return repositoryItem;
  });
}

function createTaskTreeItems(root: string, tasks: SidebarTask[]): vscode.TreeItem[] {
  return tasks
    .filter((task) => task.root === root && !task.archived)
    .sort((firstTask, secondTask) => secondTask.updated - firstTask.updated)
    .map((task) => {
      const status = taskStatus(task.conversations);
      const showRunning =
        status.icon !== 'sync~spin' &&
        task.conversations.some((conversation) => conversation.status === 'running');
      const taskItem = new vscode.TreeItem(
        showRunning ? '↻ ' + task.title : task.title,
        task.git ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None,
      );
      const description = [status.label, task.git?.branch].filter(Boolean).join(' · ');

      taskItem.id = 'task:' + task.id;
      taskItem.description = description;
      taskItem.tooltip = task.title + '\n' + description;
      taskItem.accessibilityInformation = { label: task.title + ', ' + description };
      taskItem.iconPath = new vscode.ThemeIcon(status.icon);
      taskItem.contextValue = 'task';
      taskItem.command = { command: 'monoflow.openTask', title: 'Open task', arguments: [task.id] };
      return taskItem;
    });
}

function createArchivedTaskItems(tasks: SidebarTask[]): vscode.TreeItem[] {
  return tasks
    .filter((task) => task.archived)
    .map((task) => {
      const item = new vscode.TreeItem(task.title);
      item.id = 'task:' + task.id;
      item.iconPath = new vscode.ThemeIcon('archive');
      item.contextValue = 'archivedTask';
      item.description = repositoryLabel(task);
      item.tooltip = task.title + '\n' + item.description;
      item.accessibilityInformation = {
        label: `Archived task, ${task.title}, ${item.description}`,
      };
      item.command = { command: 'monoflow.openTask', title: 'Open task', arguments: [task.id] };
      return item;
    });
}
