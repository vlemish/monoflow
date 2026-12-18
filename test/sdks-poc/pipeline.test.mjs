import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createPipeline } from './harness/pipeline.mjs';

function fixture(t, provider, options) {
  const run = createPipeline(provider, options);
  t.after(run.dispose);
  const word = readFileSync(join(run.root, 'input.txt'), 'utf8').trim();
  const scope = provider === 'codex' ? '.agents' : '.claude';
  const skill = name => readFileSync(join(run.root, scope, 'skills', name, 'SKILL.md'), 'utf8');
  const orchestrator = skill('monoflow-pipeline');
  for (const name of ['monoflow-propose', 'monoflow-publish']) {
    assert.ok(orchestrator.includes(name));
    assert.ok(skill(name).includes('name: ' + name));
  }
  const stamp = skill('monoflow-publish').match(/publication stamp (\d{4})/)[1];
  const write = text => writeFileSync(join(run.root, 'result.txt'), text);
  return { run, word, write, stamp };
}

test('Codex approval requires the correct artifact', t => {
  const { run, word, write, stamp } = fixture(t, 'codex');
  assert.ok(existsSync(join(run.root, '.agents/skills/monoflow-pipeline/SKILL.md')));
  assert.match(run.prompt, /^\$monoflow-pipeline .*subagent/);
  run.check('REVIEW 1 ' + word.toUpperCase());
  assert.equal(run.prompt, 'APPROVE 1');
  assert.throws(() => run.check('DONE 1'), { code: 'ENOENT' });
  write(word);
  assert.throws(() => run.check('DONE 1'), assert.AssertionError);
  write(word.toUpperCase());
  assert.throws(() => run.check('DONE 1'), assert.AssertionError);
  write(word.toUpperCase() + ' ' + stamp + '\n');
  run.check('DONE 1');
  assert.equal(run.prompt, undefined);
});

test('Claude revision rejects stale approval and keeps the revised word', t => {
  const { run, word, write, stamp } = fixture(t, 'claude', { revise: true, delegate: true });
  assert.ok(existsSync(join(run.root, '.claude/skills/monoflow-pipeline/SKILL.md')));
  assert.match(run.prompt, /^\/monoflow-pipeline .*subagent/);
  run.check('REVIEW 1 ' + word.toUpperCase());
  assert.equal(run.prompt, 'CHANGE lower');
  run.check('REVIEW 2 ' + word);
  assert.equal(run.prompt, 'APPROVE 1');
  assert.throws(() => run.check('DONE 1'), assert.AssertionError);
  run.check('REVIEW 2 ' + word);
  assert.equal(run.prompt, 'APPROVE 2');
  write(word + ' ' + stamp);
  run.check('DONE 2');
  assert.equal(run.prompt, undefined);
});

test('A correct review message cannot hide a premature write', t => {
  const { run, word, write } = fixture(t, 'codex');
  write(word.toUpperCase());
  assert.throws(() => run.check('REVIEW 1 ' + word.toUpperCase()), /before approval/);
});

test('Solo mode still uses the orchestrator', t => {
  const { run } = fixture(t, 'claude', { delegate: false });
  assert.equal(run.prompt, '/monoflow-pipeline Use solo mode.');
});
