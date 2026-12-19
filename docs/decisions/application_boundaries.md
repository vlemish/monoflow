---
type: decision
created: 2026-12-19
updated: 2026-12-19
verified: 2026-12-19
sources:
  - src/extension.ts
  - docs/integrations/claude_limitations.md
  - docs/integrations/codex_starting_and_recovering_sessions.md
---
# Application boundaries and execution

## Decision

Use a modular monolith in the VS Code Extension Host. Organize use cases as vertical slices. Ports and adapters isolate the application from providers, persistence and VS Code. Pass dependencies explicitly through constructors or functions. Keep the first shell small and create boundaries as features arrive.

Group feature code by user action so one change stays local. Use public feature APIs for direct calls and typed events for independent reactions. Avoid a mandatory mediator or dependency injection framework. See the [dependency diagram](../architecture.md).

## Execution lifecycle for future sessions

The owning window starts and stops provider execution through an execution port. Switching or closing tabs leaves sessions running. On graceful host shutdown, stop owned processes. After a crash or reload, reconcile persisted history, flag interrupted work and let the user choose to resume. Never infer a live session from a saved ID.

An independent service adds process ownership, IPC and approval routing. Revisit a hybrid design with a separate execution process if agents must survive window shutdown or frequent reloads. [Claude](../integrations/claude_limitations.md) needs a surviving query owner for in-flight work. [Codex](../integrations/codex_starting_and_recovering_sessions.md) demonstrated reconnection to a surviving App Server.
