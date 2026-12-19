import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ESLint } from 'eslint';

const eslint = new ESLint({ fix: true });

async function lintExample(code) {
  const [result] = await eslint.lintText(code, { filePath: 'src/fixture.ts' });
  return result;
}

test('separates type declarations and preserves attached documentation', async () => {
  const input =
    'export interface Task { id: string }\n/** Saved data */\nexport type Saved = Task;';
  const result = await lintExample(input);

  assert.equal(result.output, input.replace('\n/**', '\n\n/**'));
  assert.equal((await lintExample(result.output)).errorCount, 0);
});

test('keeps adjacent fields together and separates methods', async () => {
  const result = await lintExample(
    'export class Agent {\n  id = 0;\n  run = 1;\n  start() {}\n  stop() {}\n}',
  );

  assert.equal(
    result.output,
    'export class Agent {\n  id = 0;\n  run = 1;\n\n  start() {}\n\n  stop() {}\n}',
  );
});

test('rejects nested choices and permits a simple ternary', async () => {
  const result = await lintExample(
    'export const nested = first ? 1 : second ? 2 : 3;\nexport const simple = first ? 1 : 2;',
  );

  assert.deepEqual(
    result.messages.map((message) => message.ruleId),
    ['no-nested-ternary'],
  );
});
