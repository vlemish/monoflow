export const NO_REPOSITORY = 'monoflow:no-repository';

export const PermissionMode = {
  Default: 'default',
  ReadOnly: 'read-only',
  WorkspaceWrite: 'workspace-write',
} as const;

export const ConversationStatus = {
  Idle: 'idle',
  Running: 'running',
  Waiting: 'waiting',
  Interrupted: 'interrupted',
  Failed: 'failed',
} as const;

export const EntryKind = {
  User: 'user',
  Assistant: 'assistant',
  Tool: 'tool',
  Notice: 'notice',
  Error: 'error',
} as const;
