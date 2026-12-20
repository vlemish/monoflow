---
type: feature
created: 2026-12-19
updated: 2026-12-19
verified: 2026-12-19
sources:
  - src/adapters/repositories.ts
  - src/extension.ts
  - webview/main.tsx
  - webview/composer.tsx
  - src/presentation/context.ts
---
# Direct sessions

Open Workspace from the native tree. The sidebar and New task share a list of Git repositories and worktrees. Discovery searches grouping folders and stops at each repository root. A folder with no repositories remains available as a fallback. Run Monoflow: Refresh Repositories after cloning or removing a repository. Create a task with an optional name, comma-separated text or URL references and the first conversation. A task tab can add and switch between independent conversations. Dashboard rows target a specific conversation, even if another one in the same task is running.

The composer attaches editor content or selections, and @ searches paths. File navigation checks the resolved path against the task root. The host owns [execution](../components/execution.md) and the [catalog](../components/session_catalog.md). Closing a tab leaves running turns active. Stop affects the selected conversation.

The composer requests model suggestions for the selected repository and provider. Effort lists the reasoning levels advertised for the selected model and is disabled when none are available. Model and Effort each inherit provider settings by default. Explicit choices belong to the conversation and persist across reloads. Failed turns restore the submitted prompt unless a newer draft exists. Draft writes are coalesced and flushed on shutdown. Active turns periodically checkpoint output on incoming events. After reload, stale approvals are removed and unfinished turns need explicit user input.
