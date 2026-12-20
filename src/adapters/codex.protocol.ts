export const CodexMethod = {
  Initialize: 'initialize',
  Initialized: 'initialized',
  AccountRead: 'account/read',
  ModelList: 'model/list',
  ConfigRead: 'config/read',
  ThreadResume: 'thread/resume',
  ThreadStart: 'thread/start',
  ThreadUnsubscribe: 'thread/unsubscribe',
  TurnStart: 'turn/start',
  TurnInterrupt: 'turn/interrupt',
  AgentMessageDelta: 'item/agentMessage/delta',
  ItemStarted: 'item/started',
  ItemCompleted: 'item/completed',
  TurnCompleted: 'turn/completed',
  PermissionsApproval: 'item/permissions/requestApproval',
  CommandApproval: 'item/commandExecution/requestApproval',
  FileChangeApproval: 'item/fileChange/requestApproval',
} as const;

export const CodexItemType = {
  Text: 'text',
  UserMessage: 'userMessage',
  AgentMessage: 'agentMessage',
  Reasoning: 'reasoning',
} as const;

export const CodexApprovalPolicy = {
  Never: 'never',
  OnRequest: 'on-request',
} as const;

export const CodexSandboxType = {
  ReadOnly: 'readOnly',
  WorkspaceWrite: 'workspaceWrite',
} as const;

export const CodexTurnStatus = {
  Completed: 'completed',
} as const;

export const CodexApprovalDecision = {
  Accept: 'accept',
  Decline: 'decline',
} as const;

export interface CodexRpcResult {
  data?: Array<{
    id: string;
    isDefault?: boolean;
    defaultReasoningEffort?: string;
    supportedReasoningEfforts?: Array<{ reasoningEffort: string }>;
  }>;
  nextCursor?: string;
  activePermissionProfile?: { id: string } | null;
  cwd?: string;
  thread?: { id: string };
  approvalsReviewer?: string;
  turn?: { id: string };
  account?: { type: string };
  config?: { model?: string | null; model_reasoning_effort?: string | null };
}

export interface CodexThreadItem {
  type: string;
  command?: string;
  text?: string;
  changes?: { path: string }[];
}

export interface CodexNotification {
  method: string;
  id?: number | string;
  params: {
    permissions?: Record<string, unknown>;
    threadId: string;
    turnId?: string;
    delta?: string;
    item?: CodexThreadItem;
    turn?: { id?: string; status: string; error?: { message: string } };
  };
}
