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
const create = () =>
  newTask({ ...input, references: [...input.references], draft: { text: 'Fix', attachments: [] } });
it('keeps conversations and references independent', async () => {
  const task = create();
  task.conversations.push(
    newConversation({
      type: 'add',
      taskId: task.id,
      provider: 'codex',
      settings: input.settings,
      draft: { text: 'Review', attachments: [] },
    }),
  );
  const [a, b] = task.conversations;
  expect(a.id).not.toBe(b.id);
  expect(task.references).toEqual(['A', 'https://example.org']);
  const events = [];
  for await (const event of fake.run({
    id: b.id,
    root: task.root,
    settings: b.settings,
    prompt: b.draft.text,
    signal: new AbortController().signal,
    approve: async () => false,
  }))
    events.push(event);
  expect(events.at(-1)).toEqual({ type: 'delta', text: 'Review' });
  expect(a.draft.text).toBe('Fix');
});
it('persists drafts, scopes roots, invalidates approvals and rejects stale saves', () => {
  const dir = mkdtempSync(join(tmpdir(), 'monoflow-'));
  const path = join(dir, 'tasks.db');
  const db = catalog(path);
  const other = catalog(path);
  try {
    const task = create();
    const [c] = task.conversations;
    c.status = 'waiting';
    c.approvals.push({ id: '1', title: 'edit', detail: 'file' });
    db.save(task);
    expect(other.list(['/else'])).toEqual([]);
    const saved = recover(other.list(['/repo'])[0]);
    expect(saved.conversations[0]).toMatchObject({
      status: 'interrupted',
      approvals: [],
      draft: c.draft,
    });
    db.save(task);
    expect(() => other.save(saved)).toThrow(/another window/);
  } finally {
    db.close();
    other.close();
    rmSync(dir, { recursive: true });
  }
});
