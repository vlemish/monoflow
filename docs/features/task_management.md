---
type: feature
created: 2026-12-18
updated: 2026-12-20
verified: 2026-12-20
sources:
  - src/tasks.ts
  - src/features/tasks.ts
  - src/presentation/taskFilters.ts
  - src/presentation/workspaceTree.ts
  - webview/main.tsx
  - webview/filters.tsx
  - package.json
  - src/extension.ts
---
# Task management

## Create and find tasks

Choose **New task** in Workspace or run **Monoflow: New Task**. The plus action on a repository or worktree preselects its directory. Check the directory before starting the [direct session](direct_sessions.md). A blank name uses up to 70 characters from the first line of the trimmed prompt.

Search matches part of a task name regardless of case. Combine it with a repository, archive state, conversation status and provider. Status and provider must match the same conversation. Each result opens that conversation. Reset shows active tasks across all repositories.

## Rename, archive and restore

Use **Actions** in Workspace or a task tab, or the sidebar task context menu. Rename changes the task title and leaves conversation titles intact. Finish or stop running and waiting conversations before archiving.

Archived tasks disappear from the sidebar and the default Workspace view. Select **Archived** or **All tasks** to read their histories. Restore a task to resume conversations or start a new one. The [session catalog](../components/session_catalog.md) preserves session identifiers, histories and drafts through these changes.

## Legacy Memento implementation

`monoflow.contextRoot` is an application scoped string setting. Empty means unset; absolute paths and `~/` paths are accepted by context root expansion. Relative paths are rejected. Provider executable settings default to `codex` and `claude` and are machine scoped.

The task shape, default creation status, persistence calls and context path expansion are implemented in [`src/tasks.ts`](../../src/tasks.ts). A task records provider (`codex` or `claude`), transport (`app-server` or `terminal`), repository root, branch, optional ticket/context directory, session ID, status, archival state and artifact links. Task state is persisted through the supplied VS Code `Memento`. See [task store](../components/task_store.md).
