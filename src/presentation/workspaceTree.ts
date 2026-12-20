import { taskStatus } from './taskStatus.js';
import { basename } from 'node:path';
import * as vscode from 'vscode';
import type { Task } from '../domain/session.js';
import { NO_REPOSITORY } from '../domain/session.constants.js';

type SidebarTask = Pick<Task, 'id' | 'root' | 'title' | 'updated' | 'archived' | 'conversations'>;

export function workspaceChildren(
  parent: vscode.TreeItem | undefined,
  roots: string[],
  tasks: SidebarTask[],
  repositoryRoot: (root: string) => string | undefined = (root) => root,
) {
  if (!parent) return createWorkspaceTreeItems();
  if (parent.id === 'repositories') return createRepositoryTreeItems(roots, tasks, repositoryRoot);
  if (parent.id === 'no-repository') return createTaskTreeItems(NO_REPOSITORY, tasks);

  const root = parent.resourceUri?.fsPath;
  if (!root || !roots.includes(root)) return [];

  return createTaskTreeItems(root, tasks);
}

function createWorkspaceTreeItems(): vscode.TreeItem[] {
  const workspaceItem = new vscode.TreeItem('Workspace');
  workspaceItem.iconPath = new vscode.ThemeIcon('home');
  workspaceItem.command = { command: 'monoflow.openPanel', title: 'Open workspace' };

  const repositories = new vscode.TreeItem(
    'Repositories',
    vscode.TreeItemCollapsibleState.Expanded,
  );
  repositories.id = 'repositories';

  const noRepository = new vscode.TreeItem(
    'No repository',
    vscode.TreeItemCollapsibleState.Collapsed,
  );
  noRepository.id = 'no-repository';
  noRepository.iconPath = new vscode.ThemeIcon('comment-discussion');
  noRepository.contextValue = 'noRepositoryGroup';
  noRepository.command = {
    command: 'monoflow.openPanel',
    title: 'Open tasks without a repository',
    arguments: [NO_REPOSITORY],
  };

  return [workspaceItem, repositories, noRepository];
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
      const taskItem = new vscode.TreeItem(task.title);
      taskItem.id = 'task:' + task.id;
      const status = taskStatus(task.conversations);
      taskItem.description = status.label;
      taskItem.tooltip = task.title + '\n' + status.label;
      taskItem.accessibilityInformation = { label: task.title + ', ' + status.label };
      taskItem.iconPath = new vscode.ThemeIcon(status.icon);
      taskItem.contextValue = 'task';
      taskItem.command = { command: 'monoflow.openTask', title: 'Open task', arguments: [task.id] };
      return taskItem;
    });
}
