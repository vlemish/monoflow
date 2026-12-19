import { query, type Options, type Query, type SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Agent, AgentEvent, Run } from '../ports/agent.js';

export class Claude implements Agent {
  private readonly activeStreams = new Set<Query>();

  constructor(private readonly executable: string) {}

  async models(root: string) {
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
      return (await stream.supportedModels()).map((model) => model.value);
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
          if (event.type === 'delta') streamedText = true;
          if (event.type === 'result') finalText = event.text;
          else yield event;
        }
      }

      if (finalText && !streamedText) yield { type: 'delta', text: finalText };
    } finally {
      request.signal.removeEventListener('abort', abortStream);
      this.activeStreams.delete(stream);
      stream.close();
    }
  }

  private createOptions(request: Run): Options {
    const readOnly = request.settings.permission === 'read-only';
    let permissionMode: Options['permissionMode'];
    if (readOnly) permissionMode = 'plan';
    else if (request.settings.permission === 'workspace-write') permissionMode = 'acceptEdits';

    return {
      cwd: request.root,
      pathToClaudeCodeExecutable: this.executable,
      settingSources: ['user', 'project', 'local'],
      ...(readOnly ? { strictMcpConfig: true, tools: ['Read', 'Glob', 'Grep'] } : {}),
      ...(permissionMode ? { permissionMode } : {}),
      ...(request.settings.model ? { model: request.settings.model } : {}),
      includePartialMessages: true,
      canUseTool: (toolName, input) => this.approveTool(request, readOnly, toolName, input),
    };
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

  private *eventsForMessage(
    message: SDKMessage,
  ): Generator<AgentEvent | { type: 'result'; text: string }> {
    if (message.type === 'system' && message.subtype === 'init') {
      yield { type: 'session', id: message.session_id };
    } else if (message.type === 'stream_event') {
      const event = message.event;
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        yield { type: 'delta', text: event.delta.text };
      }
    } else if (message.type === 'assistant') {
      for (const block of message.message.content) {
        if (block.type !== 'tool_use') continue;

        const input = block.input as Record<string, unknown>;
        const files = typeof input.file_path === 'string' ? [input.file_path] : undefined;
        yield {
          type: 'tool',
          title: block.name,
          text: JSON.stringify(block.input),
          ...(files ? { files } : {}),
        };
      }
    } else if (message.type === 'user' && Array.isArray(message.message.content)) {
      for (const block of message.message.content) {
        if (block.type === 'tool_result') {
          yield { type: 'tool', title: 'Tool result', text: JSON.stringify(block.content) };
        }
      }
    } else if (message.type === 'result') {
      if (message.subtype !== 'success' || message.is_error) {
        throw new Error(
          'Claude Code run failed. Check CLI authentication with claude auth status.',
        );
      }
      yield { type: 'result', text: message.result };
    }
  }

  dispose(): void {
    for (const stream of this.activeStreams) stream.close();
    this.activeStreams.clear();
  }
}
