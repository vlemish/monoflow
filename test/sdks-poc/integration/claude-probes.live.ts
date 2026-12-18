import { model } from './claude-model.js';
import { claudeProbe } from './claude-probe.js';
import { agents } from './claude-agents.js';
import { command, permissions, clarification, context, mcp } from './claude-interaction.js';
import { lifecycle, inspection } from './claude-lifecycle.js';
import { pipeline } from './claude-pipeline.js';

claudeProbe('inspection', inspection);
claudeProbe('model', model);
claudeProbe('lifecycle', lifecycle);
claudeProbe('command', command);
claudeProbe('permissions', permissions);
claudeProbe('clarification', clarification);
claudeProbe('context', context);
claudeProbe('mcp', mcp);
claudeProbe('pipeline', pipeline);
claudeProbe('agents', p => agents(p));
claudeProbe('parallel', p => agents(p, true));
