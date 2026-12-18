import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { it, expect, vi } from 'vitest';
import { createCodex } from '../providers/codex.js';

function setup(auth = 'chatgpt', status = 'completed') {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const server = Object.assign(new EventEmitter(), { stdin, stdout, stderr: new PassThrough(), kill: vi.fn() });
  const requests: any[] = [];
  const send = (value: unknown) => stdout.write(JSON.stringify(value) + '\n');
  stdin.on('data', chunk => {
    const message = JSON.parse(chunk.toString());
    requests.push(message);
    const { id, method } = message;
    if (!method || method === 'initialized') return;
    const responses: Record<string, unknown> = {
      initialize: { userAgent: 'codex/0.163.0' },
      'account/read': { account: { type: auth } },
      'model/list': { data: [{ id: 'test-model' }] },
      'skills/list': { data: [{ skills: [{ name: 'skill-a' }] }] },
      'thread/start': { thread: { id: 'th-1' } },
      'turn/start': { turn: { id: 't' } },
    };
    if (method === 'turn/start') send({ id, method: 'item/commandExecution/requestApproval', params: {} });
    send({ id, result: responses[method] });
    if (method === 'turn/start') {
      send({ method: 'item/agentMessage/delta', params: { threadId: 'th-1', delta: 'hello' } });
      send({ method: 'turn/completed', params: { threadId: 'th-1', turn: { id: 't', status } } });
    }
  });
  const provider = createCodex(vi.fn(), { spawn: () => server as unknown as ChildProcessWithoutNullStreams, timeoutMs: 500 });
  return { server, provider, requests };
}

it('discovers models and skills, handles concurrent server calls and assembles streamed text', async () => {
  const { provider, requests } = setup();
  await expect(provider.connect()).resolves.toEqual({ version: '0.163.0', auth: 'chatgpt' });
  expect(requests[1]).toEqual({ method: 'initialized' });
  expect(await provider.models()).toEqual(['test-model']);
  expect(await provider.skills('/tmp')).toEqual(['skill-a']);
  expect(requests.at(-1).params.cwds).toEqual(['/tmp']);
  const id = await provider.start('/tmp');
  expect(await provider.send(id, 'hi')).toEqual({ id: 'th-1', text: 'hello' });
  expect(requests.at(-1).result.decision).toBe('decline');
  await provider.close();
});

it('rejects API authentication and closes the server', async () => {
  const { provider, server } = setup('apiKey');
  await expect(provider.connect()).rejects.toThrow(/ChatGPT/);
  expect(server.kill).toHaveBeenCalled();
});

it('never treats a failed turn as a successful reply', async () => {
  const { provider } = setup('chatgpt', 'failed');
  await provider.connect();
  await expect(provider.send(await provider.start('/tmp'), 'hi')).rejects.toThrow(/failed/);
  await provider.close();
});

it('I01 rejects outstanding work when the server disappears and refuses further calls', async () => {
  const { provider, server } = setup();
  await provider.connect();
  server.stdin.removeAllListeners('data');
  const work = provider.send('thread', 'fixture');
  server.emit('exit', 1);
  await expect(work).rejects.toThrow('disconnected');
  await expect(provider.models()).rejects.toThrow('disconnected');
  await provider.close();
});

it('I07 ignores unrelated notifications and duplicated completions', async () => {
  const { provider, server } = setup();
  await provider.connect();
  server.stdin.removeAllListeners('data');
  const work = provider.send('owned', 'fixture');
  const send = (data: unknown) => server.stdout.write(JSON.stringify(data) + '\n');
  send({ id: 3, result: { turn: { id: 'active' } } });
  send({ method: 'turn/started', params: { threadId: 'owned', turn: { id: 'active' } } });
  for (const [threadId, turnId, delta] of [['other', 'active', 'bad'], ['owned','old','bad'], ['owned','active','ok']]) {
    send({ method: 'item/agentMessage/delta', params: { threadId, turnId, delta } });
  }
  for (let n = 0; n < 2; n++) {
    send({ method: 'turn/completed', params: { threadId: 'owned', turn: { id: 'active', status: 'completed' } } });
  }
  await expect(work).resolves.toEqual({ id: 'owned', text: 'ok' });
  await provider.close();
});
