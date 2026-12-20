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

Each task owns a repository root or the reserved `monoflow:no-repository` key, title, optional free-form references and independent conversations. The optional archived flag defaults to active when absent. Rename, archive and restore save the full task, including pending drafts. Each conversation owns its provider session identifier, settings, draft, turn entries and pending approvals. An empty model means provider default.

The SQLite worker stores validated task snapshots by ID and filters reads by discovered repository roots and open workspace folders. The host includes the reserved key even when no folder is open. The key never serves as a filesystem path. This keeps older tasks saved against a parent folder accessible. A revision check rejects stale writers from another window. Recovery clears pending approvals and marks unfinished turns interrupted. A saved session ID alone cannot indicate active work.

The [legacy Memento store](task_store.md) remains separate.

See [conversation execution](execution.md).
