export type EventSink = (direction: 'in' | 'out', name: string, data: unknown) => void;
// turns holds every parent result of one request, including turns started by background task notifications.
export type SessionReply = { id: string; text: string; turns?: string[] };

export interface Provider {
  connect(): Promise<{version: string; auth: string}>;
  models(): Promise<string[]>;
  skills(cwd: string): Promise<string[]>;
  start(cwd: string): Promise<string>;
  send(id: string, prompt: string): Promise<SessionReply>;
  history(id: string): Promise<string[]>;
  resume(id: string, cwd: string): Promise<void>;
  interrupt(id: string): Promise<void>;
  close(): Promise<void>;
}
