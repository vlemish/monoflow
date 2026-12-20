import { it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { catalog } from '../adapters/catalog.js';
import { newConversation, newTask, recover } from './tasks.js';
import { fake } from '../adapters/fake.js';

const input = {
  type: 'create',
  provider: 'claude',
  settings: { model: '', permission: 'default' },
  root: '/repo',
  references: [' A ', 'A', 'https://example.org'],
  draft: { text: 'Fix', attachments: [] },
  title: '',
} as const;

const createTestTask = () =>
  newTask({ ...input, references: [...input.references], draft: { text: 'Fix', attachments: [] } });

it('keeps conversations and references independent', async () => {
  const task = createTestTask();
  task.conversations.push(
    newConversation({
      type: 'add',
      taskId: task.id,
      provider: 'codex',
      settings: input.settings,
      draft: { text: 'Review', attachments: [] },
    }),
  );

  const [initialConversation, reviewConversation] = task.conversations;
  expect(initialConversation.id).not.toBe(reviewConversation.id);
  expect(task.references).toEqual(['A', 'https://example.org']);

  const events = [];
  for await (const event of fake.run({
    id: reviewConversation.id,
    root: task.root,
    settings: reviewConversation.settings,
    prompt: reviewConversation.draft.text,
    signal: new AbortController().signal,
    approve: async () => false,
  }))
    events.push(event);

  expect(events.at(-1)).toEqual({ type: 'delta', text: 'Review' });
  expect(initialConversation.draft.text).toBe('Fix');
});

it('persists drafts, scopes roots, invalidates approvals and rejects stale saves', () => {
  const directory = mkdtempSync(join(tmpdir(), 'monoflow-'));
  const path = join(directory, 'tasks.db');
  const originalCatalog = catalog(path);
  const secondCatalog = catalog(path);

  try {
    const task = createTestTask();
    const [conversation] = task.conversations;
    conversation.settings.effort = 'medium';
    conversation.status = 'waiting';
    conversation.approvals.push({ id: '1', title: 'edit', detail: 'file' });

    originalCatalog.save(task);

    expect(secondCatalog.list(['/else'])).toEqual([]);

    const restoredTask = recover(secondCatalog.list(['/repo'])[0]);

    expect(restoredTask.conversations[0]).toMatchObject({
      status: 'interrupted',
      settings: { effort: 'medium' },
      approvals: [],
      draft: conversation.draft,
    });

    originalCatalog.save(task);
    expect(() => secondCatalog.save(restoredTask)).toThrow(/another window/);
  } finally {
    originalCatalog.close();
    secondCatalog.close();
    rmSync(directory, { recursive: true });
  }
});
