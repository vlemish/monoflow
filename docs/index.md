---
type: index
created: 2026-12-18
updated: 2026-12-19
verified: 2026-12-19
sources: []
---
# Documentation index

[Architecture and decisions](architecture.md) — Project structure, boundaries, lifecycle, storage and performance.

## Integrations

- [Codex integration findings](integrations/codex_feasibility.md) — Persistent App Server recovery, approvals, subagents, accounting and the full 63-row evidence matrix.
- [Claude integration results](integrations/claude_feasibility.md) — Live Windows results, mediated decisions, lifecycle behavior, accepted limitations, harness fixes, and safe rerun guidance.

## Product behavior

- [Direct sessions](features/direct_sessions.md)
- [Task management](features/task_management.md)
- [Task store](components/task_store.md)
- [Session catalog](components/session_catalog.md)

Open `docs/` as an Obsidian vault. Validate note structure and token limits with `npm ci` followed by `npm run knowledge`; see the [Obsidian knowledge skill](../.agents/skills/code-knowledge/SKILL.md) for authoring conventions.
