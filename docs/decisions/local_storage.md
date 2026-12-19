---
type: decision
created: 2026-12-19
updated: 2026-12-19
verified: 2026-12-19
sources:
  - test/extension/suite.cjs
  - src/tasks.ts
  - package.json
---
# Local storage

## Compatibility

The smoke test creates a temporary database through built-in node:sqlite. VS Code 1.105.0 on Linux x64 runs Node 22.19.0 and reports SQLite as experimental. This avoids shipping separate native database binaries. See the [test baseline](../performance.md).

## Future persistence

Use one SQLite database in globalStorageUri per extension storage environment. Cross-workspace queries and transactions suit history and usage records. A shared catalog does not grant control over another window's running sessions. Coordinate ownership before implementing execution across windows.

Store task metadata, drafts, session identifiers, completed messages, tool metadata, agent relationships, decisions and usage. Deduplicate replayed usage. Discard individual streaming chunks. Leave native recovery data with the provider. Keep artifacts and large outputs in files referenced by the database. Use VS Code settings and storage for preferences and UI state.

Add migrations with each feature. Keep blocking database work off the host event loop. The current [Memento store](../components/task_store.md) writes the entire array on update. Direct sessions use a [SQLite catalog](../components/session_catalog.md) with no legacy migration.
