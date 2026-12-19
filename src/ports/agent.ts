import type { Provider, Settings } from '../domain/session.js';

export interface Run {
  id: string; // conversation ID
  root: string;
  sessionId?: string;
  prompt: string;
  settings: Settings;
  signal: AbortSignal;
  approve: (title: string, detail: string) => Promise<boolean>;
}

export type AgentEvent =
  | { type: 'session'; id: string }
  | { type: 'delta'; text: string }
  | { type: 'tool'; title: string; text: string; files?: string[] };

export interface Agent {
  run(request: Run): AsyncIterable<AgentEvent>;
  dispose(): void;
}

export type Agents = Record<Provider, Agent>;
