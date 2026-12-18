---
type: feature
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - src/tasks.ts
  - package.json
---
# Task management

Monoflow is a VS Code extension for running and reviewing local coding sessions across repositories. The manifest declares a Tasks view, an activity bar container, New Task and Refresh view title commands, and Open Task and Set Context Folder commands. These declarations do not by themselves establish that the corresponding UI flows are implemented.

`monoflow.contextRoot` is an application scoped string setting. Empty means unset; absolute paths and `~/` paths are accepted by context root expansion. Relative paths are rejected. Provider executable settings default to `codex` and `claude` and are machine scoped.

The task shape, default creation status, persistence calls and context path expansion are implemented in [`src/tasks.ts`](../../src/tasks.ts). A task records provider (`codex` or `claude`), transport (`app-server` or `terminal`), repository root, branch, optional ticket/context directory, session ID, status, archival state and artifact links. Task state is persisted through the supplied VS Code `Memento`. See [task store](../components/task_store.md).
