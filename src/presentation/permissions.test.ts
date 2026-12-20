import { expect, it } from 'vitest';
import { settings } from '../domain/session.js';
import {
  automaticReview,
  permissionSelection,
  reviewDescription,
  selectPermission,
} from './permissions.js';

const original = settings.parse({ permission: 'workspace-write', model: 'custom', effort: 'high' });

it('keeps legacy workspace write manual and persists the explicit automatic choice', () => {
  const automatic = selectPermission(original, automaticReview);
  const restored = settings.parse(JSON.parse(JSON.stringify(automatic)));

  expect(permissionSelection('codex', original)).toBe('workspace-write');
  expect(permissionSelection('codex', restored)).toBe(automaticReview);
  expect(restored).toEqual({ ...original, approvalsReviewer: 'auto_review' });
  expect(reviewDescription('claude', original)).toBeUndefined();
});

it.each(['default', 'read-only', 'workspace-write'])(
  'clears automatic review when selecting %s',
  (permission) => {
    const automatic = selectPermission(original, automaticReview);

    expect(selectPermission(automatic, permission)).toEqual({ ...original, permission });
  },
);

it('rejects automatic review outside workspace write and unsupported reviewer values', () => {
  const automatic = selectPermission(original, automaticReview);

  expect(settings.safeParse({ ...automatic, permission: 'read-only' }).success).toBe(false);
  expect(settings.safeParse({ ...automatic, permission: 'default' }).success).toBe(false);
  expect(settings.safeParse({ ...automatic, approvalsReviewer: 'always' }).success).toBe(false);
});
