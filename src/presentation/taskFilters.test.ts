import { expect, it } from 'vitest';
import type { Task } from '../domain/session.js';
import { filterTasks } from './taskFilters.js';

const tasks: Task[] = [
  {
    id: 'one',
    title: 'Fix Login',
    root: '/work/app',
    references: [],
    updated: 1,
    conversations: [
      {
        id: 'a',
        title: 'Investigate',
        provider: 'codex',
        status: 'running',
        settings: { model: '', permission: 'default' },
        draft: { text: '', attachments: [] },
        entries: [],
        approvals: [],
      },
      {
        id: 'b',
        title: 'Review',
        provider: 'claude',
        status: 'idle',
        settings: { model: '', permission: 'default' },
        draft: { text: '', attachments: [] },
        entries: [],
        approvals: [],
      },
    ],
  },
  {
    id: 'two',
    title: 'Old Work',
    root: '/work/other',
    references: [],
    updated: 2,
    archived: true,
    conversations: [
      {
        id: 'c',
        title: 'Deploy',
        provider: 'codex',
        status: 'failed',
        settings: { model: '', permission: 'default' },
        draft: { text: '', attachments: [] },
        entries: [],
        approvals: [],
      },
    ],
  },
];

const allFilters = { query: '', root: '', archive: 'all', status: '', provider: '' };

it('matches query, repository, archive, status, and provider on the same conversation', () => {
  expect(
    filterTasks(tasks, {
      ...allFilters,
      query: 'FIX',
      root: '/work/app',
      archive: 'active',
      status: 'idle',
      provider: 'claude',
    }).map((task) => task.conversations.map(({ id }) => id)),
  ).toEqual([['b']]);
  expect(filterTasks(tasks, { ...allFilters, status: 'running', provider: 'claude' })).toEqual([]);
});

it('keeps only matching conversations in shallow task copies', () => {
  const result = filterTasks(tasks, { ...allFilters, status: 'running' });
  expect(result[0].conversations.map(({ id }) => id)).toEqual(['a']);
  expect(result[0]).not.toBe(tasks[0]);
  expect(tasks[0].conversations).toHaveLength(2);
});

it('filters archived tasks and can search task names case-insensitively', () => {
  expect(filterTasks(tasks, { ...allFilters, archive: 'active' }).map(({ id }) => id)).toEqual([
    'one',
  ]);
  expect(
    filterTasks(tasks, { ...allFilters, archive: 'archived', query: ' OLD ' }).map(({ id }) => id),
  ).toEqual(['two']);
});
