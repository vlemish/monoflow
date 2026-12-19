---
type: feature
created: 2026-12-19
updated: 2026-12-19
verified: 2026-12-19
sources:
  - src/extension.ts
  - webview/main.tsx
  - webview/composer.tsx
  - src/presentation/context.ts
---
# Direct sessions

Open Workspace from the native tree. Repository entries filter by open workspace folder. Create a task with an optional name, comma-separated text or URL references and the first conversation. A task tab can add and switch between independent conversations. Dashboard rows target a specific conversation, even if another one in the same task is running.

The composer attaches editor content or selections, and @ searches paths. File navigation checks the resolved path against the workspace folder. The host owns [execution](../components/execution.md) and the [catalog](../components/session_catalog.md). Closing a tab leaves running turns active. Stop affects the selected conversation.

Focus the model field to request suggestions from the chosen provider. Leave it empty to inherit provider settings. Failed turns restore the submitted prompt unless a newer draft exists. Draft writes are coalesced and flushed on shutdown. Active turns periodically checkpoint output on incoming events. After reload, stale approvals are removed and unfinished turns need explicit user input.
