---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/providers/claude.ts
  - test/sdks-poc/integration/claude-agents.ts
---
# Harness fixes

[Claude overview](./claude_feasibility.md)

These Windows and timing problems were fixed in `test/sdks-poc` before the final run:

| Problem | Effect before the fix | Fix |
|---|---|---|
| `providers/claude.ts` used the first line of `where claude`, which is the npm shim without an extension. Node cannot start it. | A02 was reported as blocked, and no checks ran. | On win32, select the `.exe` entry. A unit test covers it. Note: on this machine the first `.exe` on PATH was an old WinGet install (2.1.92), so put the intended CLI first on PATH. |
| The temporary fixture directory was still locked by the exiting CLI (EBUSY). The error was thrown in `finally`. | Three probe groups failed, and their observations were missing from `comparison.md`. | `rmSync` retries, cleanup failures only log a warning, and evidence is written before cleanup. |
| `run()` returned at the first `result`. | Relayed child decisions arriving in later parent turns were missed (F16, F17, F19–F23). | Keep reading while tasks are running, or while a task notification is being answered. Return every parent turn in `turns`. A unit test covers it. |
