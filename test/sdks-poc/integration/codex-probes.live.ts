import { it } from 'vitest';
import { probe } from './probe.js';
import { inspection } from './inspection.js';
import { lifecycle } from './lifecycle.js';
import { agents } from './agents.js';
import { reconnect } from './reconnect.js';
import { permissions, clarification } from './permissions.js';
import { pipeline } from './pipeline.js';
import { mcp } from './mcp.js';

it('inspection', () => probe('inspection', inspection));
it('lifecycle', () => probe('lifecycle', lifecycle));
it('agents', () => probe('agents', agents));
it('reconnect', () => probe('reconnect', reconnect));
it('permissions', () => probe('permissions', permissions));
it('clarification', () => probe('clarification', clarification));
it('pipeline', () => probe('pipeline', pipeline));
it('mcp', () => probe('mcp', mcp));
