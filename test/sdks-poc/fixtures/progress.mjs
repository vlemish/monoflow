import { createInterface } from 'node:readline';

// Minimal local MCP fixture. No filesystem, network, or external side effects.
const tool = {
  name: 'report_stage',
  description: 'Acknowledge a test workflow stage.',
  inputSchema: { type: 'object', properties: { stage: { type: 'string' } }, required: ['stage'] },
};
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id == null) continue;
  let result;
  if (method === 'initialize') {
    result = { protocolVersion: params.protocolVersion, capabilities: { tools: {} },
      serverInfo: { name: 'monoflow-fixture', version: '1.0.0' } };
  } else if (method === 'tools/list') result = { tools: [tool] };
  else if (method === 'tools/call' && params.name === tool.name && typeof params.arguments?.stage === 'string') {
    const stage = params.arguments.stage;
    result = { content: [{ type: 'text', text: stage }], structuredContent: { stage } };
  } else if (method === 'ping') result = {};
  console.log(JSON.stringify({ jsonrpc: '2.0', id,
    ...(result ? { result } : { error: { code: -32601, message: 'Unsupported' } }) }));
}
