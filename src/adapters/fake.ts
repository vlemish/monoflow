import { AgentEventType, type Agent } from '../ports/agent.js';

export const fake: Agent = {
  async *run({ id, prompt }) {
    yield { type: AgentEventType.Session, id };
    yield { type: AgentEventType.Delta, text: prompt };
  },
  dispose() {},
};
