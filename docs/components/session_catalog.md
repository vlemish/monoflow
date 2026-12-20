---
type: component
created: 2026-12-20
updated: 2026-12-20
verified: 2026-12-20
sources:
  - src/extension.ts
  - src/domain/session.ts
  - src/features/tasks.ts
  - src/adapters/catalog.ts
  - src/adapters/storage.ts
---
# Direct session catalog

Each task records its original workspace directory or the reserved `monoflow:no-repository` key, title, optional free-form references and independent conversations. The optional archived flag defaults to active when absent. Rename, archive and restore save the full task, including pending drafts. Each conversation owns its provider session identifier, settings, draft, turn entries, pending approvals and optional last successful turn timestamp (`completedAt`, milliseconds since the Unix epoch). Older snapshots load without this field. An empty model means provider default.

The SQLite worker stores validated snapshots by task ID. Git tasks persist the main repository path, local branch, comparison base and optional worktree. The catalog indexes them by main repository so a deleted linked worktree does not hide history when the main repository is open. Tasks without Git context use their original directory as the index key. This keeps older tasks saved against a parent folder accessible. A revision check rejects stale writers from another window. Recovery clears pending approvals and marks unfinished turns interrupted. A saved session ID alone cannot indicate active work.

The [legacy Memento store](task_store.md) remains separate.

See [conversation execution](execution.md).
