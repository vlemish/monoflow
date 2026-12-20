import { expect, it, vi } from 'vitest';
import type { Conversation } from '../domain/session.js';
import { workspaceChildren } from './workspaceTree.js';
import { NO_REPOSITORY } from '../domain/session.constants.js';

vi.mock('vscode', () => ({
  TreeItem: class {
    constructor(
      public label: string,
      public collapsibleState: number,
    ) {}
  },
  ThemeIcon: class {
    constructor(public id: string) {}
  },
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  Uri: { file: (fsPath: string) => ({ fsPath }) },
}));

it('opens tasks by id under their exact repository and keeps repository filters', () => {
  const roots = ['/team/api', '/other/api', '/empty'];
  const tasks = [
    { conversations: [], id: 'one', root: roots[0], title: 'Review', updated: 1 },
    { conversations: [], id: 'two', root: roots[1], title: 'Review', updated: 2 },
  ];
  const [workspace, , repositories] = workspaceChildren(undefined, roots, tasks);
  const [first, second, empty] = workspaceChildren(repositories, roots, tasks);

  expect(workspaceChildren(workspace, roots, tasks)).toEqual([]);
  expect(first.command?.arguments).toEqual([roots[0]]);
  expect(second.id).not.toEqual(first.id);
  expect(empty.collapsibleState).toBe(0);
  expect(first.collapsibleState).toBe(1);

  tasks.push({ conversations: [], id: 'three', root: roots[0], title: 'New task', updated: 3 });
  const children = workspaceChildren(first, roots, tasks);

  expect(children.map((item) => item.command?.arguments)).toEqual([['three'], ['one']]);
  expect(children[0].command?.command).toBe('monoflow.openTask');
  expect(workspaceChildren(children[0], roots, tasks)).toEqual([]);
  expect(workspaceChildren(first, [], tasks)).toEqual([]);
});

it('identifies linked worktrees while keeping navigation and tasks local to each path', () => {
  const roots = ['/main', '/linked'];
  const tasks = [
    { conversations: [], id: 'one', root: roots[0], title: 'Main task', updated: 1 },
    { conversations: [], id: 'two', root: roots[1], title: 'Linked task', updated: 2 },
  ];
  const [, , repositories] = workspaceChildren(undefined, roots, tasks);

  const [main, linked] = workspaceChildren(repositories, roots, tasks, () => roots[0]);

  expect(main.description).toBeUndefined();
  expect(linked.description).toBe('Worktree of main');
  expect(linked.command?.arguments).toEqual(['/linked']);
  expect(workspaceChildren(linked, roots, tasks).map((item) => item.label)).toEqual([
    'Linked task',
  ]);
});

it('hides archived tasks and exposes item actions on the correct nodes', () => {
  const roots = ['/repo'];
  const tasks = [
    { conversations: [], id: 'one', root: roots[0], title: 'Hidden', updated: 1, archived: true },
  ];
  const [, , repositories] = workspaceChildren(undefined, roots, tasks);
  const [repository] = workspaceChildren(repositories, roots, tasks);

  expect(repository.contextValue).toBe('repository');
  expect(repository.collapsibleState).toBe(0);
  expect(workspaceChildren(repository, roots, tasks)).toEqual([]);

  tasks[0].archived = false;
  expect(workspaceChildren(repository, roots, tasks)[0].contextValue).toBe('task');
});

it('groups repository-free tasks separately and opens their filter', () => {
  const tasks = [
    { conversations: [], id: 'free', root: NO_REPOSITORY, title: 'Free task', updated: 1 },
  ];
  const [, , , noRepository] = workspaceChildren(undefined, [], tasks);

  expect(noRepository.id).toBe('no-repository');
  expect(noRepository.contextValue).toBe('noRepositoryGroup');
  expect(noRepository.command?.arguments).toEqual([NO_REPOSITORY]);
  expect(workspaceChildren(noRepository, [], tasks).map((item) => item.label)).toEqual([
    'Free task',
  ]);
});

function conversation(id: string, status: Conversation['status']): Conversation {
  return {
    id,
    title: id,
    status,
    provider: 'codex',
    settings: { model: '', permission: 'default' },
    entries: [],
    approvals: [],
    draft: { text: '', attachments: [] },
  };
}

it('shows one attention row per waiting, failed, or interrupted conversation', () => {
  const task = {
    id: 'task',
    root: '/repo',
    title: 'Long task title',
    updated: 1,
    conversations: [
      conversation('run', 'running'),
      conversation('wait', 'waiting'),
      conversation('fail', 'failed'),
      conversation('stop', 'interrupted'),
    ],
  };
  const [, needsAttention] = workspaceChildren(undefined, ['/repo'], [task]);
  const rows = workspaceChildren(needsAttention, ['/repo'], [task]);

  expect(rows.map((row) => row.command?.arguments)).toEqual([
    ['task', 'wait'],
    ['task', 'fail'],
    ['task', 'stop'],
  ]);
  expect(rows[0].accessibilityInformation?.label).toContain('Needs input');
  expect(workspaceChildren(needsAttention, ['/repo'], [{ ...task, archived: true }])).toEqual([]);
  expect(rows.every((row) => row.contextValue === 'conversation')).toBe(true);
});

it('shows archived tasks in a collapsed group with archive context', () => {
  const task = {
    conversations: [],
    id: 'old',
    root: '/repo',
    title: 'Old task',
    updated: 1,
    archived: true,
  };
  const [, , , , archived] = workspaceChildren(undefined, ['/repo'], [task]);
  const [row] = workspaceChildren(archived, ['/repo'], [task]);

  expect(archived.collapsibleState).toBe(1);
  expect(row.id).toBe('task:old');
  expect(row.contextValue).toBe('archivedTask');
});

it('keeps waiting and running indicators ahead of long task names', () => {
  const task = {
    id: 'mixed',
    root: NO_REPOSITORY,
    title: 'Very long title '.repeat(10),
    updated: 1,
    conversations: [conversation('wait', 'waiting'), conversation('run', 'running')],
  };
  const [, , , group] = workspaceChildren(undefined, [], [task]);
  const [row] = workspaceChildren(group, [], [task]);

  expect(row.iconPath).toMatchObject({ id: 'bell' });
  expect(row.label).toBe('↻ ' + task.title);
  expect(row.accessibilityInformation?.label).toContain('Needs input (1) · Running (1)');
});
