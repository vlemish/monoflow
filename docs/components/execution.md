---
type: component
created: 2026-12-19
updated: 2026-12-20
verified: 2026-12-20
sources:
  - src/extension.ts
  - src/adapters/codexExecutable.ts
  - src/features/execution.ts
  - src/adapters/gitContext.ts
  - src/shared/gitWarning.ts
  - src/adapters/codex.ts
  - src/adapters/codex.protocol.ts
  - src/adapters/codex.test.ts
  - src/adapters/claude.ts
---
# Conversation execution

One turn runs per conversation. Independent conversations share a host coordinator, which routes decisions by conversation and approval ID. Stop denies unresolved requests. The coordinator saves the prompt before dispatch, the native session ID when known and the result after completion.

Before provider dispatch, including session resume, the host checks the saved branch and worktree against Git. It verifies the checkout root, shared Git directory and current branch. Failed checks leave the prompt available for retry. A missing worktree never redirects execution to another directory. This check does not monitor changes during an active turn.

At activation, an explicit `monoflow.codexExecutable` wins, including the literal `codex`. With an empty setting Monoflow checks the installed `openai.chatgpt` binary for the host platform and architecture. If unavailable, it uses `codex` on PATH.

Codex shares one local App Server across threads. Claude uses a query per turn, resuming its native session. Both omit model and reasoning effort overrides by default. Explicit effort applies to each turn, including resumed conversations. Claude workspace write uses acceptEdits. Codex workspace write uses the workspace sandbox with on-request approval. Manual workspace write sends `approvalsReviewer: user`. Automatic review sends `auto_review`. Both apply on thread start, resume and each turn. Codex decides whether to approve or deny automatically. Monoflow forwards any remaining command or file requests to the conversation.

A loaded thread can return its previous reviewer on resume. For an explicit mismatch, Monoflow unsubscribes an idle thread and resumes it once. If the reviewer still differs or automatic review is unconfirmed, the prompt is withheld. Older servers without reviewer metadata retain manual support. Default leaves reviewer and sandbox selection to the Codex session.

See [session storage](session_catalog.md).
