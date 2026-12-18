type UsageSummary = { turns: number; inputTokens: number; outputTokens: number };

/** Summarize normalized Codex token usage events, retaining only the latest valid
 * sample for each aliased thread/turn pair (a turn can be reported again after resume).
 */
export function summarizeCodexUsage(events: Iterable<unknown>): UsageSummary {
  const latest = new Map<string, { input: number; output: number }>();
  for (const value of events) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const event = value as Record<string, unknown>;
    if (event.direction !== 'in' || event.name !== 'thread/tokenUsage/updated') continue;
    if (typeof event.threadId !== 'string' || !event.threadId || typeof event.turnId !== 'string' || !event.turnId) continue;
    const { inputTokens: input, outputTokens: output } = event;
    if (typeof input !== 'number' || !Number.isSafeInteger(input) || input < 0 ||
        typeof output !== 'number' || !Number.isSafeInteger(output) || output < 0) continue;
    latest.set(JSON.stringify([event.threadId, event.turnId]), { input, output });
  }
  let inputTokens = 0;
  let outputTokens = 0;
  for (const sample of latest.values()) {
    inputTokens += sample.input;
    outputTokens += sample.output;
  }
  return { turns: latest.size, inputTokens, outputTokens };
}
