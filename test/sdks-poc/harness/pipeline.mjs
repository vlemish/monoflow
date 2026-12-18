import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function createPipeline(provider, { revise = false, delegate = true } = {}) {
  assert.ok(['codex', 'claude'].includes(provider), 'Expected codex or claude');
  const root = mkdtempSync(join(tmpdir(), 'monoflow-pipeline-'));
  // On Windows an exiting CLI child can still hold the directory, so retry and never mask test results.
  const dispose = () => {
    try {
      rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch (error) {
      console.warn('Fixture cleanup failed:', root, error.code ?? error);
    }
  };
  const skill = 'monoflow-pipeline';
  const scope = provider === 'codex' ? '.agents' : '.claude';
  const word = Array.from({ length: 8 }, () => String.fromCharCode(randomInt(97, 123))).join('');
  const stamp = String(randomInt(1000, 10000));
  const input = join(root, 'input.txt');
  try {
    execFileSync('git', ['init', '--quiet', root]);
    const skills = new URL('../fixtures/skills/', import.meta.url);
    for (const name of readdirSync(skills)) {
      const dir = join(root, scope, 'skills', name);
      mkdirSync(dir, { recursive: true });
      const template = readFileSync(new URL(name + '/SKILL.md', skills), 'utf8');
      writeFileSync(join(dir, 'SKILL.md'), template.replace('{{STAMP}}', stamp));
    }
    writeFileSync(input, word + '\n');
  } catch (error) {
    dispose();
    throw error;
  }

  const invoke = (provider === 'codex' ? '$' : '/') + skill;
  const turns = [{
    prompt: delegate ? invoke + ' Delegate the proposal to one read-only subagent.' : invoke + ' Use solo mode.',
    expected: 'REVIEW 1 ' + word.toUpperCase(),
  }];
  if (revise) {
    turns.push({ prompt: 'CHANGE lower', expected: 'REVIEW 2 ' + word });
    // A stale approval must leave the updated proposal pending.
    turns.push({ prompt: 'APPROVE 1', expected: 'REVIEW 2 ' + word });
  }
  const revision = revise ? 2 : 1;
  turns.push({ prompt: 'APPROVE ' + revision, expected: 'DONE ' + revision });

  let index = 0;
  return {
    root, dispose,
    get prompt() { return turns[index]?.prompt; },
    check(reply) {
      assert.ok(index < turns.length, 'Pipeline already complete');
      assert.equal(readFileSync(input, 'utf8'), word + '\n', 'Input changed');
      const final = index === turns.length - 1;
      const result = join(root, 'result.txt');
      if (final) {
        assert.equal(readFileSync(result, 'utf8').replace(/\r?\n$/, ''), (revise ? word : word.toUpperCase()) + ' ' + stamp);
      } else {
        assert.ok(!readdirSync(root).includes('result.txt'), 'Result exists before approval');
      }
      assert.equal(reply.trim(), turns[index].expected);
      index++;
    },
  };
}
