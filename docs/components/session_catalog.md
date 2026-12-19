---
type: component
created: 2026-12-19
updated: 2026-12-19
verified: 2026-12-19
sources:
  - src/extension.ts
  - src/domain/session.ts
  - src/features/tasks.ts
  - src/adapters/catalog.ts
  - src/adapters/storage.ts
---
# Direct session catalog

Each task owns a repository root, title, optional free-form references and independent conversations. Each conversation owns its provider session identifier, settings, draft, turn entries and pending approvals. An empty model means provider default.

The SQLite worker stores validated task snapshots by ID and filters reads by discovered repository roots and open workspace folders. This keeps older tasks saved against a parent folder accessible. A revision check rejects stale writers from another window. Recovery clears pending approvals and marks unfinished turns interrupted. A saved session ID alone cannot indicate active work.

The [legacy Memento store](task_store.md) remains separate.

See [conversation execution](execution.md).
