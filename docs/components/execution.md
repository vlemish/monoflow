---
type: component
created: 2026-12-19
updated: 2026-12-19
verified: 2026-12-19
sources:
  - src/features/execution.ts
  - src/adapters/codex.ts
  - src/adapters/claude.ts
---
# Conversation execution

One turn runs per conversation. Independent conversations share a host coordinator, which routes decisions by conversation and approval ID. Stop denies unresolved requests. The coordinator saves the prompt before dispatch, the native session ID when known and the result after completion.

Codex shares one local App Server across threads. Claude uses a query per turn, resuming its native session. Both leave the model unset by default. Claude workspace write uses acceptEdits. Codex workspace write uses the workspace sandbox with on-request approval. These controls have provider-specific semantics.

See [session storage](session_catalog.md).
