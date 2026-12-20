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
  - src/adapters/repositoryPreferences.ts
  - src/extension.ts
  - src/features/inputNotification.ts
  - webview/main.tsx
  - webview/composer.tsx
  - src/presentation/effort.ts
  - src/presentation/permissions.ts
  - src/adapters/codex.ts
  - src/adapters/claude.ts
  - src/presentation/context.ts
---
# Direct sessions

Open Workspace from the native tree. The sidebar and New task share a list of Git repositories and worktrees. Discovery searches grouping folders and stops at each repository root. A folder with no repositories remains available as a fallback. Run Monoflow: Refresh Repositories after cloning or removing a repository.

Workspace folder changes trigger discovery automatically. The sidebar identifies linked worktrees by their main repository when Git can resolve it. Git tasks can use an existing linked worktree of the selected repository. If the original directory disappears, another open checkout of that repository can display task history. Execution still requires the saved worktree.

Choose **No repository** in New task or use the plus button on that sidebar group. This works in an empty window. These tasks load across windows sharing the extension’s global storage. Each task uses its own persistent directory. New conversations start without repository defaults. Attach a selected file or editor selection to share a copy of its text. Workspace search, file navigation and the referenced files list are unavailable. See [provider approvals](../components/execution.md).

In New task or New conversation, choose an agent, model, effort and permission mode, then select **Save as repository defaults**. VS Code stores these defaults in workspace state. Linked worktrees share defaults within this workspace. Existing conversations keep their settings.

Expand a repository to open its active [tasks](task_management.md), sorted by most recent update. Select the repository itself to filter the workspace. Create a task with an optional name, comma-separated text or URL references and the first conversation. A task tab can add and switch between independent conversations. Dashboard rows target a specific conversation, even if another one in the same task is running.

When a background conversation requests approval, select **Open conversation** in the VS Code notification. The action opens the requesting conversation while the request is pending. A visible conversation shows the request directly.

The transcript follows incoming output at the bottom. Scroll up to read earlier messages and use **Jump to latest** to resume following. Matching command events within a turn share one expandable row. Assistant replies support Markdown with theme-aware syntax highlighting. Copy a code block from its header or copy the entire reply from the action below it.

The composer attaches editor content or selections, and @ searches paths. File navigation checks the resolved path against the selected worktree. The host owns [execution](../components/execution.md) and the [catalog](../components/session_catalog.md). Closing a tab leaves running turns active. Stop affects the selected conversation.

The composer requests model suggestions for the selected worktree and provider. Effort lists the reasoning levels advertised for the selected model and is disabled when none are available. Model and Effort inherit provider settings. The model placeholder shows the resolved default when available. Claude reports applied effort for the active model and its aliases when the SDK supports `getSettings`. Effort shows the inherited level, such as `High (default)`, or `Default` when unknown. Codex uses the configured effort when supported, then the model catalog default. Explicit choices belong to the conversation and persist across reloads. Failed turns restore the submitted prompt unless a newer draft exists. Draft writes are coalesced and flushed on shutdown. Active turns periodically checkpoint output on incoming events. After reload, stale approvals are removed and unfinished turns need explicit user input.


For Codex, **Workspace write · manual review** sends approval requests to you. **Workspace write · automatic review** lets Codex review requests within the same sandbox policy. Existing workspace-write conversations retain manual review. **Default** follows the Codex session, which can retain its prior reviewer on resume. Choose manual review explicitly to switch back.
