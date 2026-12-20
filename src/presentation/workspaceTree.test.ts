import { expect, it, vi } from 'vitest';
import { workspaceChildren } from './workspaceTree.js';

vi.mock('vscode', () => ({
  TreeItem: class {
    constructor(
      public label: string,
      public collapsibleState: number,
    ) {}
  },
  ThemeIcon: class {},
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  Uri: { file: (fsPath: string) => ({ fsPath }) },
}));

it('opens tasks by id under their exact repository and keeps repository filters', () => {
  const roots = ['/team/api', '/other/api', '/empty'];
  const tasks = [
    { id: 'one', root: roots[0], title: 'Review', updated: 1 },
    { id: 'two', root: roots[1], title: 'Review', updated: 2 },
  ];
  const [workspace, repositories] = workspaceChildren(undefined, roots, tasks);
  const [first, second, empty] = workspaceChildren(repositories, roots, tasks);

  expect(workspaceChildren(workspace, roots, tasks)).toEqual([]);
  expect(first.command?.arguments).toEqual([roots[0]]);
  expect(second.id).not.toEqual(first.id);
  expect(empty.collapsibleState).toBe(0);
  expect(first.collapsibleState).toBe(1);

  tasks.push({ id: 'three', root: roots[0], title: 'New task', updated: 3 });
  const children = workspaceChildren(first, roots, tasks);

  expect(children.map((item) => item.command?.arguments)).toEqual([['three'], ['one']]);
  expect(children[0].command?.command).toBe('monoflow.openTask');
  expect(workspaceChildren(children[0], roots, tasks)).toEqual([]);
  expect(workspaceChildren(first, [], tasks)).toEqual([]);
});

it('identifies linked worktrees while keeping navigation and tasks local to each path', () => {
  const roots = ['/main', '/linked'];
  const tasks = [
    { id: 'one', root: roots[0], title: 'Main task', updated: 1 },
    { id: 'two', root: roots[1], title: 'Linked task', updated: 2 },
  ];
  const [, repositories] = workspaceChildren(undefined, roots, tasks);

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
  const tasks = [{ id: 'one', root: roots[0], title: 'Hidden', updated: 1, archived: true }];
  const [, repositories] = workspaceChildren(undefined, roots, tasks);
  const [repository] = workspaceChildren(repositories, roots, tasks);

  expect(repository.contextValue).toBe('repository');
  expect(repository.collapsibleState).toBe(0);
  expect(workspaceChildren(repository, roots, tasks)).toEqual([]);

  tasks[0].archived = false;
  expect(workspaceChildren(repository, roots, tasks)[0].contextValue).toBe('task');
});
