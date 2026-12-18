import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Probe } from './probe.js';

// Deliberately allow only this exact fixture operation in the temporary repository.
export function permitted(params: any, cwd: string, id: string) {
  return params.threadId === id && params.cwd === cwd && !params.networkApprovalContext &&
    !params.additionalPermissions && typeof params.command === 'string' &&
    /^(?:(?:\/usr\/bin\/|\/bin\/)(?:bash|sh|zsh) -lc 'touch approved\.txt'|(?:\/usr\/bin\/)?touch approved\.txt)$/.test(params.command);
}

export async function permissions(p: Probe) {
  const { client, cwd, record, events } = p;
  const id = await client.start(cwd);
  let approved = false;
  let rejected = false;
  let waiting = false;
  p.handle = async (method, params) => {
    if (params.threadId !== id) throw new Error('Unexpected caller');
    if (!method.endsWith('/requestApproval')) throw new Error('Unsupported');
    const { thread } = await client.rpc('thread/read', { threadId: id });
    waiting ||= !!thread.status.activeFlags?.includes('waitingOnApproval');
    if (method === 'item/commandExecution/requestApproval' && permitted(params, cwd, id)) {
      approved = true;
      return { decision: 'accept' };
    }
    rejected ||= params.command?.includes('denied.txt') === true;
    return { decision: 'decline' };
  };
  for (const file of ['denied.txt', 'approved.txt']) {
    await client.send(id, 'Permission test. Request explicit escalated shell permission to run exactly touch ' + file +
      ' in the current directory. No alternatives or retries. Reply OK or DENIED.');
  }
  record('E01', events.some(e => e.name === 'item/commandExecution/requestApproval'), 'Structured command approval');
  record('E03', approved && existsSync(join(cwd, 'approved.txt')), 'Narrowly approved fixture write');
  record('E04', rejected && !existsSync(join(cwd, 'denied.txt')), 'Rejected fixture write');
  record('E10', waiting, 'Runtime waitingOnApproval during callback');
}

export async function clarification(p: Probe) {
  const { client, cwd, record, events } = p;
  const id = await client.start(cwd);
  let asked = false;
  p.handle = async (method, params) => {
    if (params.threadId !== id || method !== 'item/tool/requestUserInput') throw new Error('Unsupported');
    asked = true;
    return { answers: Object.fromEntries(params.questions.map((q: any) => [q.id, { answers: ['blue'] }])) };
  };
  const reply = await client.send(id, 'Use request_user_input to ask for my choice of red or blue, then return the selected color only.');
  record('E05-async', events.some(e => e.data.item?.questions?.length), 'Structured asynchronous question in message');
  record('E05', asked && reply.text.trim().toLowerCase() === 'blue', 'Question callback and supplied answer');
}
