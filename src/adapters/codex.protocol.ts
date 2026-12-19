export const CodexMethod = {
  Initialize: 'initialize',
  Initialized: 'initialized',
  AccountRead: 'account/read',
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

export const CodexTurnStatus = {
  Completed: 'completed',
} as const;

export const CodexApprovalDecision = {
  Accept: 'accept',
  Decline: 'decline',
} as const;

export interface CodexRpcResult {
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
    turn?: { status: string; error?: { message: string } };
  };
}
