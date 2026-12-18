import { createClaude } from '../providers/claude.js';
import { scenarios } from './scenarios.js';

scenarios('claude', createClaude);
