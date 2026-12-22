---
type: feature
created: 2026-12-18
updated: 2026-12-21
verified: 2026-12-20
sources:
  - src/tasks.ts
  - src/features/tasks.ts
  - src/features/taskGit.ts
  - src/adapters/gitContext.ts
  - src/shared/gitWarning.ts
  - webview/git.tsx
  - src/presentation/dashboard.ts
  - src/adapters/providerAvailability.ts
  - webview/composer.tsx
  - src/presentation/taskStatus.ts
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

The sidebar and Workspace summarize all conversations in each task, even when a filter hides some rows. Needs input takes priority, followed by failed, interrupted and running. Counts remain visible together. A task is idle when all conversations are idle.

## Agent Explorer

**Needs attention** lists waiting, failed and interrupted conversations in active tasks. Select a row to open that conversation, even if the task tab shows a different one. Selecting a regular task reopens the conversation selected in its open tab or the first conversation.

Use the repository or worktree context menu to create a task from the keyboard. **No repository** offers the same action without a project directory.

## Workspace dashboard

Each row opens its conversation. A task can appear in both **Needs attention** and **Running tasks**. After filtering, **Recently completed** shows up to ten idle conversations ordered by their last successful turn. **Other idle conversations** includes older results, drafts and sessions without a recorded completion time.

**Provider availability** checks the local Codex and Claude Code executables when Workspace loads. **Refresh** repeats the check. Authentication, quota and service health are outside this check. New task blocks starting an unavailable agent. Select another agent or use **Check again** after installation. Inspection-only creation remains available.

## Git context

[Inspect task changes](task_changes.md) in the Tasks sidebar.

Choose a local branch, comparison base and optional existing worktree. The form starts with the current branch. The base defaults to the target of origin/HEAD when available, then main, master, the current branch or the first available base. A branch’s upstream does not control the comparison base.

Choose **Inspection only** to save a task with its first prompt as a draft. No provider starts. The task header shows the saved association even after a checkout changes. **Refresh** checks availability. **Change Git context** lets you select a different branch, base or matching worktree while the task is active and conversations are stopped. Saving the change never sends a draft or switches branches.

## Rename, archive and restore

Use **Actions** in Workspace or a task tab, or the sidebar task context menu. Rename changes the task title and leaves conversation titles intact. Finish or stop running and waiting conversations before archiving.

Expand **Archived tasks** in the sidebar to read a task or restore it from its context menu. In Workspace, select **Archived** or **All tasks** to read archived histories. Restore a task to resume conversations or start a new one. The [session catalog](../components/session_catalog.md) preserves session identifiers, histories and drafts through these changes.

## Legacy Memento implementation

`monoflow.contextRoot` is an application scoped string setting. Empty means unset; absolute paths and `~/` paths are accepted by context root expansion. Relative paths are rejected. Provider executable settings default to `codex` and `claude` and are machine scoped.

The task shape, default creation status, persistence calls and context path expansion are implemented in [`src/tasks.ts`](../../src/tasks.ts). A task records provider (`codex` or `claude`), transport (`app-server` or `terminal`), repository root, branch, optional ticket/context directory, session ID, status, archival state and artifact links. Task state is persisted through the supplied VS Code `Memento`. See [task store](../components/task_store.md).
