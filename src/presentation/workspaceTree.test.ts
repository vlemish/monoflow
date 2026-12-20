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
