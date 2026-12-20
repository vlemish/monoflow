---
type: component
created: 2026-12-19
updated: 2026-12-20
verified: 2026-12-20
sources:
  - src/extension.ts
  - src/adapters/codexExecutable.ts
  - src/features/execution.ts
  - src/features/runGuard.ts
  - src/features/inputNotification.ts
  - src/adapters/gitContext.ts
  - src/shared/gitWarning.ts
  - src/adapters/taskDirectory.ts
  - src/adapters/codex.ts
  - src/adapters/codex.protocol.ts
  - src/adapters/codex.test.ts
  - src/adapters/claude.ts
---
# Conversation execution

One turn runs per conversation. Independent conversations share a host coordinator, which routes decisions by conversation and approval ID. Stop denies unresolved requests. The coordinator saves the prompt before dispatch, the native session ID when known and the result after completion.

A successful turn records the completion time on its conversation. Failure and cancellation preserve any earlier success. Only idle conversations qualify for [recent completions](../features/task_management.md).

Before starting a turn, the host compares the resolved working directory with active runs in this window, including runs waiting for input. Separate worktrees and separate private task directories do not conflict. **Run anyway** permits overlapping edits. Cancelling keeps the draft. Each run releases its own directory registration when it ends.

For Git tasks, before provider dispatch, including session resume, the host checks the saved branch and worktree against Git. It verifies the checkout root, shared Git directory and current branch. Failed checks leave the prompt available for retry. A missing worktree never redirects execution to another directory. This check does not monitor changes during an active turn.

At activation, an explicit `monoflow.codexExecutable` wins, including the literal `codex`. With an empty setting Monoflow checks the installed `openai.chatgpt` binary for the host platform and architecture. If unavailable, it uses `codex` on PATH.

Codex shares one local App Server across threads. Claude uses a query per turn, resuming its native session. Both omit model and reasoning effort overrides by default. Explicit effort applies to each turn, including resumed conversations. Claude workspace write uses acceptEdits. Codex workspace write uses the workspace sandbox with on-request approval. Manual workspace write sends `approvalsReviewer: user`. Automatic review sends `auto_review`. Both apply on thread start, resume and each turn. Codex decides whether to approve or deny automatically. Monoflow forwards any remaining command or file requests to the conversation.

A loaded thread can return its previous reviewer on resume. For an explicit mismatch, Monoflow unsubscribes an idle thread and resumes it once. If the reviewer still differs or automatic review is unconfirmed, the prompt is withheld. Older servers without reviewer metadata retain manual support. Default leaves reviewer and sandbox selection to the Codex session.

## Tasks without a repository

The host prepares a private directory named `task-<taskId>` under global storage on each run. Model discovery uses a separate directory. Codex must confirm the named permission profile, user reviewer and working directory on start and resume. The profile permits minimal system reads and task directory access, with network disabled. Additional permission grants expire at turn end. Read-only mode declines Codex approvals.

Claude uses a PreToolUse hook to forward each tool request, including reads and shell commands, for explicit approval. This is tool-level authorization. Review the full command before allowing it. Claude uses no project settings in this mode.

See [session storage](session_catalog.md).
