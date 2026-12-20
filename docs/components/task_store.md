---
type: component
created: 2026-12-18
updated: 2026-12-20
verified: 2026-12-20
sources:
  - src/adapters/storage.ts
  - src/adapters/catalog.ts
  - src/adapters/catalog.worker.ts
  - package.json
---
# Task store

The task store persists Monoflow tasks in a local SQLite catalog. `package.json` defines the extension configuration and build entry points; persistence is implemented by the catalog adapter and its worker.

`storage.ts` starts `catalog.worker.js` and sends list, save, and close requests over worker messages. It tracks pending requests and rejects them if the worker fails or exits. The worker opens the database and delegates task listing and writes to `catalog.ts`.

The catalog stores each task as a validated JSON body in a SQLite `tasks` table with its main repository root or original directory key and revision. Listing returns tasks for the supplied roots, including the [repository-free key](session_catalog.md) supplied by the host. Saving uses the tracked revision to reject a conflicting write. The schema uses `PRAGMA user_version=1`; an unknown version is rejected. SQLite enables WAL mode and a five-second busy timeout.

Related: [Session catalog](session_catalog.md).
