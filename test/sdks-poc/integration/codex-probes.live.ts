import { it } from 'vitest';
import { probe } from './probe.js';
import { inspection } from './inspection.js';
import { lifecycle } from './lifecycle.js';
import { agents } from './agents.js';

it('inspection', () => probe('inspection', inspection));
it('lifecycle', () => probe('lifecycle', lifecycle));
it('agents', () => probe('agents', agents));

import { reconnect } from './reconnect.js';
it('reconnect', () => probe('reconnect', reconnect));

import { permissions, clarification } from './permissions.js';
it('permissions', () => probe('permissions', permissions));
it('clarification', () => probe('clarification', clarification));
