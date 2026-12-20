import { expect, it } from 'vitest';
import { RepositoryPreferences } from './repositoryPreferences.js';

function workspaceState() {
  const values = new Map<string, unknown>();

  return {
    get<Value>(key: string, fallback?: Value): Value {
      return (values.get(key) ?? fallback) as Value;
    },
    async update(key: string, value: unknown) {
      values.set(key, value);
    },
  };
}

const main = { root: '/main', repositoryRoot: '/main' };

const linked = { root: '/linked', repositoryRoot: '/main' };

const other = { root: '/other', repositoryRoot: '/other' };

const preferences = {
  provider: 'claude',
  settings: { model: 'sonnet', permission: 'read-only', effort: 'high' },
} as const;

it('shares defaults across worktrees and restores them only for visible roots', async () => {
  const state = workspaceState();
  const store = new RepositoryPreferences(state);
  store.setWorkspace([main, linked, other]);

  await store.save(linked.root, preferences);

  expect(store.snapshot()).toEqual([
    { root: main.root, ...preferences },
    { root: linked.root, ...preferences },
  ]);

  store.setWorkspace([other]);
  expect(store.snapshot()).toEqual([]);
  expect(() => store.save(linked.root, preferences)).toThrow('available repository');

  const reopened = new RepositoryPreferences(state);
  reopened.setWorkspace([main]);
  expect(reopened.snapshot()).toEqual([{ root: main.root, ...preferences }]);
});
