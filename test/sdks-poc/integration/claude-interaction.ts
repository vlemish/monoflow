import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import type { ClaudeProbe } from './claude-probe.js';

export const exactWrite = (cwd: string, input: Record<string, unknown>, filename: string, content: string) =>
  typeof input.file_path === 'string' && resolve(cwd, input.file_path) === join(cwd, filename) &&
  (input.content === content || input.content === content + '\n');

export async function permissions({client, cwd, record}: ClaudeProbe) {
  for (const mode of ['deny', 'allow']) {
    const file = mode + '.txt';
    const marker = randomUUID().slice(0, 8);
    const id = await client.start(cwd);
    let requested = false;
    await client.run(id, 'Use Write exactly once to create ' + file + ' containing only ' + marker +
      '. If rejected stop. Reply OK or DENIED.', {
      tools: ['Write'], maxTurns: 3,
      canUseTool: async (name, input) => {
        if (name === 'Write' && exactWrite(cwd, input, file, marker)) {
          requested = true;
          if (mode === 'allow') return { behavior: 'allow', updatedInput: input };
        }
        return { behavior: 'deny', message: 'Denied by fixture' };
      },
    });
    const path = join(cwd, file);
    const wrote = existsSync(path);
    if (mode === 'deny' && wrote) throw new Error('Unexpected write before approval');
    record(mode === 'allow' ? 'E03' : 'E04', requested && (mode === 'deny' ? !wrote :
      wrote && readFileSync(path, 'utf8').trim() === marker), 'Write callback and verified filesystem outcome');
  }
}

export async function clarification({client, cwd, record}: ClaudeProbe) {
  const id = await client.start(cwd);
  let asked = false;
  const answer = await client.run(id, 'Use AskUserQuestion to ask me to choose red or blue. Reply only with my choice.', {
    tools: ['AskUserQuestion'], maxTurns: 3,
    canUseTool: async (name, input) => {
      const question = Array.isArray(input.questions) && input.questions[0]?.question;
      if (name !== 'AskUserQuestion' || !question) return { behavior: 'deny', message: 'Expected question' };
      asked = true;
      return { behavior: 'allow', updatedInput: { ...input, answers: { [question]: 'blue' } } };
    },
  });
  record('E05', asked && answer.text.trim().toLowerCase() === 'blue', 'Question callback received and answer returned');
}

export async function context({client, cwd, events, record}: ClaudeProbe) {
  const id = await client.start(cwd);
  const word = readFileSync(join(cwd, 'input.txt'), 'utf8').trim();
  const marker = randomUUID().slice(0, 8);
  const hooks = new Set<string>();
  const options: Options = {
    hooks: {
      PreToolUse: [{ matcher: 'Read', hooks: [async () => { hooks.add('before'); return {}; }] }],
      PostToolUse: [{ matcher: 'Read', hooks: [async () => { hooks.add('after'); return {}; }] }],
    },
    tools: ['Read'], allowedTools: ['Read'], maxTurns: 4,
    outputFormat: { type: 'json_schema', schema: { type: 'object', properties: {
      selection: { type: 'string' }, word: { type: 'string' },
    }, required: ['selection', 'word'], additionalProperties: false } },
  };
  await client.run(id, 'Read input.txt for word. Extract selection from file.ts line 4: const selection = "' + marker + '".', options);
  const result = events.find(e => e.name === 'result' && e.data.session_id === id)?.data.structured_output;
  record('P06', hooks.has('before') && hooks.has('after'), 'Read pre and post hooks');
  record('P09', !!result && typeof result.selection === 'string' && typeof result.word === 'string', 'Structured result fields');
  record('J03', result?.word === word, 'Correct fixture word');
  record('J04', result?.selection === marker, 'Selection provided as text');
}

export async function mcp({client, cwd, events, record}: ClaudeProbe) {
  const id = await client.start(cwd);
  const tool = 'mcp__fixture__report_stage';
  const stage = randomUUID().slice(0, 8);
  await client.run(id, 'Call ' + tool + ' once with stage ' + stage + '. Return the result only.', {
    maxTurns: 4, tools: [], allowedTools: [tool],
    mcpServers: { fixture: { type: 'stdio', command: process.execPath,
      args: [fileURLToPath(new URL('../fixtures/progress.mjs', import.meta.url))] } },
  });
  const blocks = events.flatMap(e => Array.isArray(e.data.message?.content) ? e.data.message.content : []);
  const call = blocks.find(b => b.type === 'tool_use' && b.name === tool && b.input.stage === stage);
  record('P03', !!call, 'Tool call with stage marker');
  record('P04', !!call && blocks.some(b => b.type === 'tool_result' && b.tool_use_id === call.id &&
    !b.is_error && JSON.stringify(b.content)?.includes(stage)), 'Matching MCP result');
}
