---
type: feature
created: 2026-12-19
updated: 2026-12-20
verified: 2026-12-20
sources:
  - src/presentation/markdown.ts
  - webview/icon.tsx
  - webview/transcript.css
  - src/presentation/workspaceTree.ts
  - src/shared/transcript.ts
  - webview/scroll.tsx
  - webview/transcript.tsx
  - src/adapters/repositories.ts
  - src/extension.ts
  - webview/main.tsx
  - webview/composer.tsx
  - src/presentation/context.ts
---
# Direct sessions

Open Workspace from the native tree. The sidebar and New task share a list of Git repositories and worktrees. Discovery searches grouping folders and stops at each repository root. A folder with no repositories remains available as a fallback. Run Monoflow: Refresh Repositories after cloning or removing a repository.

Expand a repository to open its tasks, sorted by most recent update. Select the repository itself to filter the workspace. Create a task with an optional name, comma-separated text or URL references and the first conversation. A task tab can add and switch between independent conversations. Dashboard rows target a specific conversation, even if another one in the same task is running.

The transcript follows incoming output at the bottom. Scroll up to read earlier messages and use **Jump to latest** to resume following. Matching command events within a turn share one expandable row. Assistant replies support Markdown with theme-aware syntax highlighting. Copy a code block from its header or copy the entire reply from the action below it.

The composer attaches editor content or selections, and @ searches paths. File navigation checks the resolved path against the task root. The host owns [execution](../components/execution.md) and the [catalog](../components/session_catalog.md). Closing a tab leaves running turns active. Stop affects the selected conversation.

Focus the model field to request suggestions from the chosen provider. Leave it empty to inherit provider settings. Failed turns restore the submitted prompt unless a newer draft exists. Draft writes are coalesced and flushed on shutdown. Active turns periodically checkpoint output on incoming events. After reload, stale approvals are removed and unfinished turns need explicit user input.
