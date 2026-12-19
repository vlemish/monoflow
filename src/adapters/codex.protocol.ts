export const CodexMethod = {
  Initialize: 'initialize',
  Initialized: 'initialized',
  AccountRead: 'account/read',
  ModelList: 'model/list',
  ThreadResume: 'thread/resume',
  ThreadStart: 'thread/start',
  TurnStart: 'turn/start',
  TurnInterrupt: 'turn/interrupt',
  AgentMessageDelta: 'item/agentMessage/delta',
  ItemStarted: 'item/started',
  ItemCompleted: 'item/completed',
  TurnCompleted: 'turn/completed',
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
  data?: { id: string }[];
  nextCursor?: string;
  thread?: { id: string };
  turn?: { id: string };
  account?: { type: string };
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
    threadId: string;
    turnId?: string;
    delta?: string;
    item?: CodexThreadItem;
    turn?: { id?: string; status: string; error?: { message: string } };
  };
}
