import assert from 'node:assert/strict';
import test from 'node:test';
import { releaseVersion } from './release-version.mjs';

test('stable releases use standard version bumps', () => {
  assert.equal(releaseVersion('1.2.3', 'patch', 'stable', []), '1.2.4');
  assert.equal(releaseVersion('1.2.3', 'minor', 'stable', []), '1.3.0');
  assert.equal(releaseVersion('1.2.3', 'major', 'stable', []), '2.0.0');
});

test('a patch continues the beta series or promotes it on the default branch', () => {
  assert.equal(releaseVersion('1.2.3', 'patch', 'beta', []), '1.2.4-beta.1');
  assert.equal(releaseVersion('1.2.4-beta.2', 'patch', 'beta', []), '1.2.4-beta.3');
  assert.equal(releaseVersion('1.2.4-beta.2', 'patch', 'stable', []), '1.2.4');
  assert.equal(releaseVersion('1.2.4-beta.2', 'minor', 'beta', []), '1.3.0-beta.1');
});

test('beta counters include other branches but only for the same base version', () => {
  const tags = ['v1.3.0-beta.10', 'v1.3.0-beta.2', 'v1.2.0-beta.21', 'v1.3.0-beta.other'];

  assert.equal(releaseVersion('1.2.3', 'minor', 'beta', tags), '1.3.0-beta.11');
});

test('invalid inputs cannot select a version', () => {
  assert.throws(() => releaseVersion('invalid', 'patch', 'stable', []), /Invalid package/);
  assert.throws(() => releaseVersion('1.2.3', 'other', 'stable', []), /Expected/);
  assert.throws(() => releaseVersion('1.2.3', 'patch', 'other', []), /Expected/);
});
