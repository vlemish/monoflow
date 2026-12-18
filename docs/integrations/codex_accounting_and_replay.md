---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/usage.ts
  - test/sdks-poc/fixtures/events/codex-resume.jsonl
---
# Accounting and replay

[Provider overview](./codex_feasibility.md)

Use `thread/tokenUsage/updated` with the owning thread ID. Keep cumulative counters per thread and the context window separately. `account/rateLimits/read` exposed quota usage and reset time. In one instrumented run the parent total matched the parent's own samples, excluding a child whose usage was separately visible. Recheck attribution for nested agents and other versions.

Resume replayed an earlier usage notification. In C05, adding that duplicate would have overstated usage by 15,465 input tokens and 75 output tokens. A tool-heavy turn also produced several distinct last-call samples. Summing notifications can overcount, while keeping just the last call can undercount. Use cumulative snapshots, retain a baseline for already-started sessions, and handle resets before calculating deltas. The [replay fixture](../../test/sdks-poc/fixtures/events/codex-resume.jsonl) uses aliases local to one capture.
