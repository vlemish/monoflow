import type { Provider, Settings } from '../domain/session.js';

export interface Run {
  id: string; // conversation ID
  root: string;
  repositoryFree?: boolean;
  sessionId?: string;
  prompt: string;
  settings: Settings;
  signal: AbortSignal;
  approve: (title: string, detail: string) => Promise<boolean>;
}

export const AgentEventType = {
  Session: 'session',
  Delta: 'delta',
  Tool: 'tool',
} as const;

export type AgentEvent =
  | { type: typeof AgentEventType.Session; id: string }
  | { type: typeof AgentEventType.Delta; text: string }
  | { type: typeof AgentEventType.Tool; title: string; text: string; files?: string[] };

export interface Agent {
  run(request: Run): AsyncIterable<AgentEvent>;
  dispose(): void;
}

export type Agents = Record<Provider, Agent>;
