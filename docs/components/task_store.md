---
type: component
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - src/tasks.ts
  - package.json
---
# Task store

[`src/tasks.ts`](../../src/tasks.ts) implements `TaskStore` and its path expansion helper. `package.json` declares extension configuration and commands, while runtime task storage behavior is in the TypeScript source.

`TaskStore` stores tasks under `monoflow.tasks.v1` in a VS Code `Memento`. On construction it loads saved tasks and changes any persisted `In progress` status to `Disconnected`, since the prior process cannot be assumed alive.

`list()` returns the in-memory readonly task array and `get(id)` finds one task. `add()` assigns a UUID, empty artifacts and `Idle` status before persisting. `updateTask()` merges permitted fields into a task; callers cannot change its `id`, `root` or `provider`. Writes are serialized through a promise chain. A failed write rejects its caller while allowing later writes to proceed.

Context root expansion trims input, resolves `~` and `~/...` against the home directory, normalizes absolute paths and returns `undefined` for empty or relative values. `package.json` declares the extension activation, settings, views and commands; it does not define further task persistence behavior.
