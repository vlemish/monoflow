import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import type { Probe } from './probe.js';

export async function mcp({client, cwd, record}: Probe) {
  const server = 'monoflow_fixture';
  const script = fileURLToPath(new URL('../fixtures/progress.mjs', import.meta.url));
  const { thread } = await client.rpc('thread/start', {
    cwd, modelProvider: 'openai', model: 'gpt-6-luna', sandbox: 'read-only',
    config: { mcp_servers: { [server]: { command: process.execPath, args: [script] } } },
  });
  const threadId = thread.id;
  const status = await client.rpc('mcpServerStatus/list', { threadId, serverName: server });
  const tool = 'report_stage';
  const found = status.data.some((s: any) => s.name === server && s.tools?.[tool]);
  record('P01', found, 'Thread-local MCP server and tool visible');
  if (!found) return;
  const stage = randomUUID();
  const result = await client.rpc('mcpServer/tool/call', { threadId, server, tool, arguments: { stage } });
  record('P04', !result.isError && result.structuredContent?.stage === stage, 'Structured stage marker returned via MCP');
}
