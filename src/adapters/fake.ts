import type { Agent } from '../ports/agent.js';

export const fake: Agent = {
  async *run({ id, prompt }) {
    yield { type: 'session', id };
    yield { type: 'delta', text: prompt };
  },
  dispose() {},
};
