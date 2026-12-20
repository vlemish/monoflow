import { query, type Options, type Query, type SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { ModelOption } from '../domain/session.js';
import { PermissionMode } from '../domain/session.constants.js';
import type { Agent, AgentEvent, Run } from '../ports/agent.js';
import { AgentEventType } from '../ports/agent.js';
import {
  ClaudeContentBlockType,
  ClaudeDeltaType,
  ClaudeMessageSubtype,
  ClaudeMessageType,
  ClaudeStreamEventType,
} from './claude.protocol.js';

interface FinalResult {
  type: 'result';
  text: string;
}

type ClaudeRunEvent = AgentEvent | FinalResult;

interface SettingsReader {
  getSettings?: () => Promise<{ applied?: { model?: string; effort?: string | null } }>;
}

async function readAppliedSettings(stream: Query & SettingsReader) {
  // Some SDK versions expose getSettings at runtime only.
  if (!stream.getSettings) return;

  try {
    const { applied } = await stream.getSettings();
    return applied;
  } catch {
    // Older CLIs can still return the model catalog.
    return;
  }
}

export class Claude implements Agent {
  private readonly activeStreams = new Set<Query>();

  constructor(private readonly executable: string) {}

  async models(root: string): Promise<ModelOption[]> {
    let release!: () => void;
    const done = new Promise<void>((resolve) => {
      release = resolve;
    });
    const stream = query({
      // Hold the input open for discovery without sending a user turn.
      prompt: {
        [Symbol.asyncIterator]() {
          return {
            async next() {
              await done;
              return { done: true as const, value: undefined };
            },
          };
        },
      },
      options: {
        cwd: root,
        pathToClaudeCodeExecutable: this.executable,
        tools: [],
        strictMcpConfig: true,
        settingSources: ['user', 'project', 'local'],
      },
    });
    this.activeStreams.add(stream);
    const timeout = setTimeout(() => stream.close(), 30000);
    try {
      const models = await stream.supportedModels();
      const applied = await readAppliedSettings(stream);
      const defaultModel = models.find((model) => model.value === 'default');
      const activeModel = applied?.model;

      function matchesAppliedModel(model: (typeof models)[number]) {
        return (
          !!activeModel && (model.resolvedModel === activeModel || model.value === activeModel)
        );
      }

      const inheritedModel = models.find(matchesAppliedModel) ?? defaultModel;

      return models.map((model) => {
        const efforts: string[] =
          model.supportsEffort !== false ? (model.supportedEffortLevels ?? []) : [];
        const defaultEffort =
          matchesAppliedModel(model) && applied?.effort && efforts.includes(applied.effort)
            ? applied.effort
            : undefined;

        return {
          id: model.value,
          resolvedModel: model.resolvedModel,
          efforts,
          defaultEffort,
          isDefault: model === inheritedModel,
        };
      });
    } finally {
      clearTimeout(timeout);
      release();
      this.activeStreams.delete(stream);
      stream.close();
    }
  }

  async *run(request: Run): AsyncIterable<AgentEvent> {
    const options = this.createOptions(request);
    const stream = query({
      prompt: request.prompt,
      options: {
        ...options,
        ...(request.sessionId ? { resume: request.sessionId } : { sessionId: request.id }),
      },
    });

    this.activeStreams.add(stream);
    const abortStream = () => {
      void stream.interrupt().catch(() => stream.close());
    };
    request.signal.addEventListener('abort', abortStream, { once: true });

    let streamedText = false;
    let finalText: string | undefined;
    try {
      for await (const message of stream) {
        if (request.signal.aborted) break;

        for (const event of this.eventsForMessage(message)) {
          if (event.type === AgentEventType.Delta) streamedText = true;
          if (event.type === 'result') finalText = event.text;
          else yield event;
        }
      }

      if (finalText && !streamedText) yield { type: AgentEventType.Delta, text: finalText };
    } finally {
      request.signal.removeEventListener('abort', abortStream);
      this.activeStreams.delete(stream);
      stream.close();
    }
  }

  private createOptions(request: Run): Options {
    const effort = this.requestedEffort(request);
    const readOnly = request.settings.permission === PermissionMode.ReadOnly;
    const useProviderDefaultPermissions = request.settings.permission === PermissionMode.Default;
    let permissionMode: Options['permissionMode'];
    if (readOnly) permissionMode = 'plan';
    else if (request.settings.permission === PermissionMode.WorkspaceWrite)
      permissionMode = 'acceptEdits';

    return {
      cwd: request.root,
      pathToClaudeCodeExecutable: this.executable,
      settingSources: request.repositoryFree ? [] : ['user', 'project', 'local'],
      strictMcpConfig: true,
      ...(readOnly ? { tools: ['Read', 'Glob', 'Grep'] } : {}),
      ...(!useProviderDefaultPermissions && permissionMode ? { permissionMode } : {}),
      ...(request.settings.model ? { model: request.settings.model } : {}),
      ...(effort ? { effort } : {}),
      includePartialMessages: true,
      canUseTool: (toolName, input) => this.approveTool(request, readOnly, toolName, input),
      hooks: request.repositoryFree ? this.taskHooks(request, readOnly) : undefined,
    };
  }

  private taskHooks(request: Run, readOnly: boolean): Options['hooks'] {
    return {
      PreToolUse: [
        {
          hooks: [
            async (input) => {
              if (input.hook_event_name !== 'PreToolUse') return {};
              const decision = await this.approveTool(
                request,
                readOnly,
                input.tool_name,
                input.tool_input as Record<string, unknown>,
              ).catch(() => ({ behavior: 'deny' as const }));

              return {
                hookSpecificOutput: {
                  hookEventName: 'PreToolUse',
                  permissionDecision: request.signal.aborted ? 'deny' : decision.behavior,
                },
              };
            },
          ],
        },
      ],
    };
  }

  private requestedEffort(request: Run): Options['effort'] {
    const effort = request.settings.effort;
    if (!effort) return undefined;

    const validEfforts = ['low', 'medium', 'high', 'xhigh', 'max'];
    if (!validEfforts.includes(effort)) {
      throw new Error(`Unsupported Claude effort: ${effort}`);
    }

    return effort as NonNullable<Options['effort']>;
  }

  private async approveTool(
    request: Run,
    readOnly: boolean,
    toolName: string,
    input: Record<string, unknown>,
  ) {
    if (request.signal.aborted) return { behavior: 'deny' as const, message: 'Run cancelled' };

    const writeTool = /^(Write|Edit|NotebookEdit|Bash|MultiEdit)$/.test(toolName);
    if (readOnly && writeTool) {
      return { behavior: 'deny' as const, message: 'Read-only permission blocks changes' };
    }

    const approved = await request.approve(toolName, JSON.stringify(input));
    return approved
      ? { behavior: 'allow' as const, updatedInput: input }
      : { behavior: 'deny' as const, message: 'Approval denied' };
  }

  private *eventsForMessage(message: SDKMessage): Generator<ClaudeRunEvent> {
    switch (message.type) {
      case ClaudeMessageType.System:
        yield* this.eventsForSystemMessage(message);
        return;
      case ClaudeMessageType.StreamEvent:
        yield* this.eventsForStreamMessage(message);
        return;
      case ClaudeMessageType.Assistant:
        yield* this.eventsForAssistantMessage(message);
        return;
      case ClaudeMessageType.User:
        yield* this.eventsForUserMessage(message);
        return;
      case ClaudeMessageType.Result:
        yield this.eventForResultMessage(message);
        return;
      default:
        return;
    }
  }

  private *eventsForSystemMessage(
    message: Extract<SDKMessage, { type: typeof ClaudeMessageType.System }>,
  ): Generator<AgentEvent> {
    if (message.subtype !== ClaudeMessageSubtype.Init) return;

    yield { type: AgentEventType.Session, id: message.session_id };
  }

  private *eventsForStreamMessage(
    message: Extract<SDKMessage, { type: typeof ClaudeMessageType.StreamEvent }>,
  ): Generator<AgentEvent> {
    const event = message.event;
    if (event.type !== ClaudeStreamEventType.ContentBlockDelta) return;
    if (event.delta.type !== ClaudeDeltaType.Text) return;

    yield { type: AgentEventType.Delta, text: event.delta.text };
  }

  private *eventsForAssistantMessage(
    message: Extract<SDKMessage, { type: typeof ClaudeMessageType.Assistant }>,
  ): Generator<AgentEvent> {
    for (const block of message.message.content) {
      switch (block.type) {
        case ClaudeContentBlockType.ToolUse:
          yield this.eventForToolUse(block);
          break;
        default:
          break;
      }
    }
  }

  private eventForToolUse(
    block: Extract<
      Extract<
        SDKMessage,
        { type: typeof ClaudeMessageType.Assistant }
      >['message']['content'][number],
      { type: typeof ClaudeContentBlockType.ToolUse }
    >,
  ): AgentEvent {
    const input = block.input as Record<string, unknown>;
    const files = typeof input.file_path === 'string' ? [input.file_path] : undefined;

    return {
      type: AgentEventType.Tool,
      title: block.name,
      text: JSON.stringify(block.input),
      ...(files ? { files } : {}),
    };
  }

  private *eventsForUserMessage(
    message: Extract<SDKMessage, { type: typeof ClaudeMessageType.User }>,
  ): Generator<AgentEvent> {
    if (!Array.isArray(message.message.content)) return;

    for (const block of message.message.content) {
      switch (block.type) {
        case ClaudeContentBlockType.ToolResult:
          yield {
            type: AgentEventType.Tool,
            title: 'Tool result',
            text: JSON.stringify(block.content),
          };
          break;
        default:
          break;
      }
    }
  }

  private eventForResultMessage(
    message: Extract<SDKMessage, { type: typeof ClaudeMessageType.Result }>,
  ): FinalResult {
    if (message.subtype !== ClaudeMessageSubtype.Success || message.is_error) {
      throw new Error('Claude Code run failed. Check CLI authentication with claude auth status.');
    }

    return { type: 'result', text: message.result };
  }

  dispose(): void {
    for (const stream of this.activeStreams) stream.close();
    this.activeStreams.clear();
  }
}
