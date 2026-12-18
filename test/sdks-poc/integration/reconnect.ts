import WebSocket from 'ws';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createCodex, codexEnv } from '../providers/codex.js';
import type { Probe } from './probe.js';

export async function reconnect({ cwd, record, emit }: Probe) {
  const sock = join(cwd, 'test.sock');
  const env = codexEnv();
  const server = spawn('codex', ['app-server', '--listen', 'unix://' + sock], { cwd, env, stdio: 'ignore' });
  const seen: Array<{name: string; data: any; connection: number}> = [];
  const clients = [1, 2].map(connection => createCodex((dir, name, data) => {
    if (dir === 'in') seen.push({ name, data, connection });
    emit(dir, name, data);
  }, { socket: async () => {
    const ws = new WebSocket('ws+unix://' + sock + ':/', { handshakeTimeout: 5000 });
    await once(ws, 'open');
    return ws;
  }, timeoutMs: 15_000 }));
  const [a,b] = clients;
  try {
    for (let n = 0; n < 100 && !existsSync(sock); n++) await sleep(50);
    if (!existsSync(sock)) throw new Error('No local app-server socket');
    await a.connect();
    const threadId = await a.start(cwd);
    const { turn } = await a.rpc('turn/start', {
      threadId, effort: 'medium', input: [{ type: 'text', text: 'Run sleep 6 once in the shell then reply only RECOVERED.' }],
    });
    await a.close();
    await sleep(250);
    await b.connect();
    const result = await b.rpc('thread/resume', { threadId });
    record('C06-status', result.thread.status?.type === 'active', 'Second client joined active thread after first disconnected');
    const completed = () => seen.some(e => e.connection === 2 && e.name === 'turn/completed' &&
      e.data.threadId === threadId && e.data.turn.id === turn.id && e.data.turn.status === 'completed');
    for (let n = 0; n < 300 && !completed(); n++) await sleep(100);
    record('C06-events', completed(), 'Same turn completion delivered to new client');
    record('C06-history', (await b.history(threadId)).some(t => t.includes('RECOVERED')), 'Recovered final message from original thread');
  } finally {
    await Promise.all(clients.map(c => c.close()));
    server.kill();
  }
}
