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
