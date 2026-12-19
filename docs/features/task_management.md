---
type: feature
created: 2026-12-18
updated: 2026-12-19
verified: 2026-12-19
sources:
  - src/tasks.ts
  - package.json
  - src/extension.ts
---
# Task management

The extension registers an empty Tasks tree and a Monoflow editor panel. Task commands and storage are outside the current shell. See the [architecture](../architecture.md).

`monoflow.contextRoot` is an application scoped string setting. Empty means unset; absolute paths and `~/` paths are accepted by context root expansion. Relative paths are rejected. Provider executable settings default to `codex` and `claude` and are machine scoped.

The task shape, default creation status, persistence calls and context path expansion are implemented in [`src/tasks.ts`](../../src/tasks.ts). A task records provider (`codex` or `claude`), transport (`app-server` or `terminal`), repository root, branch, optional ticket/context directory, session ID, status, archival state and artifact links. Task state is persisted through the supplied VS Code `Memento`. See [task store](../components/task_store.md).
