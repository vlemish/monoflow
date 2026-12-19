import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';

type ClaudeSystemMessage = Extract<SDKMessage, { type: 'system' }>;

type ClaudeResultMessage = Extract<SDKMessage, { type: 'result' }>;

type ClaudeStreamEventMessage = Extract<SDKMessage, { type: 'stream_event' }>;

type ClaudeAssistantMessage = Extract<SDKMessage, { type: 'assistant' }>;

type ClaudeUserMessage = Extract<SDKMessage, { type: 'user' }>;

type ClaudeContentBlockType =
  | ClaudeAssistantMessage['message']['content'][number]['type']
  | Exclude<ClaudeUserMessage['message']['content'], string>[number]['type'];

export const ClaudeMessageType = {
  System: 'system',
  StreamEvent: 'stream_event',
  Assistant: 'assistant',
  User: 'user',
  Result: 'result',
} as const satisfies Record<string, SDKMessage['type']>;

export const ClaudeMessageSubtype = {
  Init: 'init',
  Success: 'success',
} as const satisfies Record<
  string,
  ClaudeSystemMessage['subtype'] | ClaudeResultMessage['subtype']
>;

export const ClaudeStreamEventType = {
  ContentBlockDelta: 'content_block_delta',
} as const satisfies Record<string, ClaudeStreamEventMessage['event']['type']>;

export const ClaudeDeltaType = {
  Text: 'text_delta',
} as const satisfies Record<
  string,
  Extract<ClaudeStreamEventMessage['event'], { type: 'content_block_delta' }>['delta']['type']
>;

export const ClaudeContentBlockType = {
  ToolUse: 'tool_use',
  ToolResult: 'tool_result',
} as const satisfies Record<string, ClaudeContentBlockType>;
