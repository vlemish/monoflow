import * as vscode from 'vscode';
import type { GitContext } from '../domain/session.js';
import type { ChangeFile, TaskChanges } from '../domain/gitChanges.js';
import { commitFiles, inspectGitTask } from '../adapters/gitInspection.js';

class ChangeNode extends vscode.TreeItem {
  constructor(
    label: string,
    icon: string,
    readonly children?: () => Promise<vscode.TreeItem[]>,
  ) {
    super(
      label,
      children ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None,
    );
    this.iconPath = new vscode.ThemeIcon(icon);
  }
}

export function changeChildren(
  parent: vscode.TreeItem,
  getTask: (id: string) => { git?: GitContext },
) {
  if (parent instanceof ChangeNode)
    return parent.children?.().catch((error) => [new ChangeNode(String(error), 'warning')]) ?? [];
  if (parent.contextValue !== 'task' || !parent.id?.startsWith('task:')) return undefined;
  const taskId = parent.id.slice(5);
  const { git: context } = getTask(taskId);
  if (!context) return [];
  const node = new ChangeNode('Changes', 'git-branch', async () =>
    groups(taskId, context, await inspectGitTask(context)),
  );
  node.description = context.branch + ' → ' + context.base;
  node.id = 'changes:' + taskId;
  return [node];
}

function groups(taskId: string, context: GitContext, changes: TaskChanges) {
  function files(items: ChangeFile[]) {
    return items.map((file) => fileItem(taskId, context, file));
  }

  const local = group('Uncommitted', 'edit', changes.uncommitted, async () =>
    files(changes.uncommitted),
  );
  if (!changes.worktree) local.description = 'Committed changes only';
  const outgoing = group('Outgoing commits', 'cloud-upload', changes.commits, async () =>
    changes.commits.map(({ id, subject }) => {
      const item = new ChangeNode(subject || id.slice(0, 8), 'git-commit', async () =>
        files(await commitFiles(context.repositoryRoot, id)),
      );
      item.description = id.slice(0, 8);
      item.tooltip = id + '\n' + subject;
      return item;
    }),
  );
  if (changes.upstreamMissing) {
    outgoing.description = 'No upstream';
    outgoing.tooltip =
      'No upstream is available. All task changes still compares against ' + context.base + '.';
  }
  const all = group('All task changes', 'diff', changes.all, async () => files(changes.all));
  const nodes = [local, outgoing, all];
  if (changes.warning) nodes.unshift(new ChangeNode(changes.warning, 'warning'));
  return nodes;
}

function group(
  label: string,
  icon: string,
  items: unknown[],
  load: () => Promise<vscode.TreeItem[]>,
) {
  const node = new ChangeNode(label, icon, items.length ? load : undefined);
  node.description = String(items.length);
  return node;
}

function fileItem(taskId: string, context: GitContext, file: ChangeFile) {
  const item = new ChangeNode(file.path, 'diff-' + file.status);
  item.description = [file.layer, file.status].filter(Boolean).join(' · ');
  item.tooltip = file.previousPath ? file.previousPath + ' → ' + file.path : file.path;
  item.command = {
    command: 'monoflow.openTaskDiff',
    title: 'Open task diff',
    arguments: [taskId, context, file],
  };
  return item;
}
