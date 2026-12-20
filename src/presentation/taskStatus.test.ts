import { expect, it } from 'vitest';
import { taskStatus } from './taskStatus.js';

it('keeps active counts visible in attention order', () => {
  const status = taskStatus([
    { status: 'running' },
    { status: 'interrupted' },
    { status: 'waiting' },
    { status: 'idle' },
    { status: 'failed' },
    { status: 'running' },
  ]);

  expect(status).toEqual({
    label: 'Needs input (1) · Failed (1) · Interrupted (1) · Running (2)',
    icon: 'bell',
  });
});

it('uses idle only when there is no other state', () => {
  expect(taskStatus([{ status: 'idle' }]).label).toBe('Idle');
  expect(taskStatus([{ status: 'running' }, { status: 'idle' }]).label).toBe('Running (1)');
});
