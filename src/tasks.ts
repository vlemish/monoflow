import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import path from 'node:path';
import type { Memento } from 'vscode';

export type Provider = 'codex' | 'claude';

export type TaskStatus = 'Idle' | 'In progress' | 'Stopped' | 'Finished' | 'Failed' | 'Disconnected';

export interface ArtifactLink {
  id: string;
  root: 'repo' | 'context';
  relativePath: string;
  title?: string;
}

export interface TaskReview {
  id: string;
  title: string;
  revision: string;
  artifacts: string[];
  decision?: 'approve' | 'request-changes';
  acknowledged?: boolean;
  fingerprint?: string;
}

export interface Task {
  id: string;
  title: string;
  root: string;
  provider: Provider;
  transport: 'app-server' | 'terminal';
  sessionId?: string;
  baseline?: string;
  branch: string;
  ticket?: string;
  contextDirectory?: string;
  status: TaskStatus;
  archived?: boolean;
  artifacts: ArtifactLink[];
}

const KEY = 'monoflow.tasks.v1';

export class TaskStore {
  private tasks: Task[];
  private writes = Promise.resolve();

  constructor(private readonly state: Memento) {
    this.tasks = state.get<Task[]>(KEY, []).map(task => ({
      ...task,
      status: task.status === 'In progress' ? 'Disconnected' : task.status,
    }));
  }

  list(): readonly Task[] {
    return this.tasks;
  }

  get(id: string): Task | undefined {
    return this.tasks.find(task => task.id === id);
  }

  async add(task: Omit<Task, 'id' | 'artifacts' | 'status'>): Promise<Task> {
    const created: Task = { ...task, id: randomUUID(), artifacts: [], status: 'Idle' };
    await this.update(tasks => [...tasks, created]);
    return created;
  }

  async updateTask(id: string, changes: Partial<Omit<Task, 'id' | 'root' | 'provider'>>): Promise<Task | undefined> {
    await this.update(tasks => tasks.map(task => task.id === id ? { ...task, ...changes } : task));
    return this.get(id);
  }

  private update(transform: (tasks: Task[]) => Task[]): Promise<void> {
    const write = this.writes.then(async () => {
      const next = transform(this.tasks);
      await this.state.update(KEY, next);
      this.tasks = next;
    });
    this.writes = write.catch(() => undefined);
    return write;
  }
}

export function expandContextRoot(setting: string): string | undefined {
  const value = setting.trim();
  if (!value) return undefined;
  if (/^~(?:[/\\]|$)/.test(value)) return path.resolve(homedir(), value.slice(2));
  return path.isAbsolute(value) ? path.normalize(value) : undefined;
}
