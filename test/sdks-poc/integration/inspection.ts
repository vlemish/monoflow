import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Probe } from './probe.js';

export async function inspection({ client, cwd, record }: Probe) {
  async function inspect(id: string, detail: string, fn: () => Promise<boolean>) {
    try { record(id, !!await fn(), detail); }
    catch { record(id, false, 'RPC or fixture check failed'); }
  }
  const models = (await client.rpc('model/list')).data;
  record('B02', models.some((m: any) => m.supportedReasoningEfforts?.length && m.inputModalities?.length), 'Efforts and input modalities');
  record('B03', models.some((m: any) => m.isDefault), 'Default model identified');
  const list = async () => (await client.rpc('skills/list', { cwds: [cwd], forceReload: true })).data[0].skills;
  const path = join(cwd, '.agents/skills/monoflow-propose/SKILL.md');
  const initial = (await list()).find((s: any) => s.path === path);
  record('O01', initial?.scope === 'repo' && !!initial.description, 'Repository skill source and description');
  const source = readFileSync(path, 'utf8');
  writeFileSync(path, source.replace('Produce a requested', 'Revised fixture to produce a requested'));
  record('H10', (await list()).some((s: any) => s.path === path && s.description.startsWith('Revised fixture')), 'Explicit refresh sees edited metadata');
  writeFileSync(join(cwd, '.agents/skills/monoflow-publish/SKILL.md'), source);
  record('O03', (await list()).filter((s: any) => s.name === 'monoflow-propose').length === 2, 'Same-name duplicate sources visible');
  await inspect('P01-list', 'MCP server listing endpoint', async () => Array.isArray((await client.rpc('mcpServerStatus/list')).data));
  await inspect('P05-list', 'Hook listing endpoint', async () => Array.isArray((await client.rpc('hooks/list', { cwds: [cwd] })).data));
  await inspect('G08', 'Quota usage and reset time', async () => {
    const { rateLimits } = await client.rpc('account/rateLimits/read');
    return typeof rateLimits.primary?.usedPercent === 'number' && !!rateLimits.primary.resetsAt;
  });
  const dir = mkdtempSync(join(tmpdir(), 'monoflow-nogit-'));
  try {
    await inspect('J02', 'Non-Git thread with requested cwd', async () => {
      const id = await client.start(dir);
      return (await client.rpc('thread/read', { threadId: id })).thread.cwd === dir;
    });
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const missing = await client.history('00000000-0000-4000-8000-000000000000').then(() => false,
    e => /RPC failed/.test(e.message));
  record('I03', missing, 'Unknown thread rejected by RPC');
}
