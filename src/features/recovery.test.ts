import { it, expect, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { catalog } from '../adapters/catalog.js';
import { newConversation, newTask, recover } from './tasks.js';
import { Execution } from './execution.js';
import type { Agent } from '../ports/agent.js';

it('reopens history and separate drafts after restart and resumes only on explicit send', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'mono-recovery-'));
  const path = join(folder, 'sessions.db');
  let db = catalog(path);
  const start = {
    type: 'create' as const,
    provider: 'codex' as const,
    title: 'Issue',
    references: ['RFC-4'],
    root: folder,
    settings: { model: '', permission: 'default' as const },
    draft: { text: 'Start', attachments: [] },
  };
  const calls: string[] = [];
  const agent: Agent = {
    async *run(r) {
      calls.push(r.sessionId ?? 'new');
      yield { type: 'session', id: r.sessionId ?? 'native-id' };
      yield { type: 'delta', text: 'Done' };
    },
    dispose() {},
  };
  const create = () =>
    new Execution(
      { codex: agent, claude: agent },
      async (t) => db.save(t),
      () => {},
    );
  try {
    const first = create();
    const task = newTask(start);
    const c = task.conversations[0];
    await first.start(task, c);
    c.draft = { text: 'Continue', attachments: [{ path: 'client.ts', line: 7, text: 'fragment' }] };
    const second = newConversation({ ...start, provider: 'claude' });
    second.status = 'waiting';
    second.approvals = [{ id: 'expired', title: 'Permission', detail: 'edit' }];
    task.conversations.push(second);
    db.save(task);
    first.dispose();
    db.close();
    db = catalog(path);
    const restored = recover(db.list([folder])[0]);
    const [a, b] = restored.conversations;
    expect(a.entries).toEqual(c.entries);
    expect(a.draft).toEqual(c.draft);
    expect(b).toMatchObject({ draft: second.draft, status: 'interrupted', approvals: [] });
    expect(calls).toEqual(['new']);
    const next = create();
    expect(() => next.answer(b.id, 'expired', true)).toThrow();
    await next.start(restored, a);
    expect(calls).toEqual(['new', 'native-id']);
    expect(a.entries).toHaveLength(4);
    expect(b.entries).toEqual([]);
    next.dispose();
  } finally {
    db.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

it('checkpoints partial output and denies outstanding decisions on shutdown', async () => {
  const task = newTask({
    type: 'create',
    provider: 'claude',
    title: '',
    references: [],
    root: '.',
    settings: { model: '', permission: 'default' },
    draft: { text: 'Check', attachments: [] },
  });
  const [c] = task.conversations;
  let allowed = true;
  const agent: Agent = {
    async *run(r) {
      yield { type: 'delta', text: 'Partial' };
      allowed = await r.approve('run', 'test');
    },
    dispose() {},
  };
  const saves: string[] = [];
  const runner = new Execution(
    { claude: agent, codex: agent },
    async (task) => {
      saves.push(JSON.stringify(task));
    },
    () => {},
  );
  const run = runner.start(task, c);
  await vi.waitFor(() => expect(c.status).toBe('waiting'));
  await runner.dispose();
  await run;
  expect(allowed).toBe(false);
  expect(JSON.parse(saves.at(-1)!).conversations[0]).toMatchObject({
    status: 'interrupted',
    approvals: [],
  });
  expect(saves.at(-1)).toContain('Partial');
});

it('shows a next step when the account rejects the provider default', async () => {
  const task = newTask({
    type: 'create',
    provider: 'codex',
    title: '',
    references: [],
    root: '.',
    settings: { model: '', permission: 'default' },
    draft: { text: 'Check', attachments: [] },
  });
  const [c] = task.conversations;
  const agent: Agent = {
    run() {
      throw Error(JSON.stringify({ error: { message: 'The selected model is not supported' } }));
    },
    dispose() {},
  };
  const runner = new Execution(
    { claude: agent, codex: agent },
    async () => {},
    () => {},
  );
  await runner.start(task, c);
  expect(c.entries.at(-1)?.text).toContain('Choose a supported model');
  expect(c.settings.model).toBe('');
  expect(c.draft.text).toBe('Check');
});
