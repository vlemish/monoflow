import { expect, it } from 'vitest';
import { permitted } from '../integration/permissions.js';

it('allows only the exact isolated permission probe command', () => {
  const request = { threadId: 'a', cwd: '/fixture', command: 'touch approved.txt' };
  expect(permitted(request, '/fixture', 'a')).toBe(true);
  for (const override of [{ threadId: 'b' }, { cwd: '/' }, { command: 'touch approved.txt; echo extra' },
    { networkApprovalContext: {} }, { additionalPermissions: {} }]) {
    expect(permitted({ ...request, ...override }, '/fixture', 'a')).toBe(false);
  }
});

it('recognizes the exact shell wrapper and rejects appended commands', () => {
  const request = { threadId: 'a', cwd: '/fixture', command: "/bin/bash -lc 'touch approved.txt'" };
  expect(permitted(request, '/fixture', 'a')).toBe(true);
  expect(permitted({ ...request, command: request.command + ' && true' }, '/fixture', 'a')).toBe(false);
});
