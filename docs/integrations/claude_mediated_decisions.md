---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/README.md
  - test/sdks-poc/harness/run-claude.mjs
  - test/sdks-poc/integration/claude-agents.ts
---
# Mediated decisions

[Claude overview](./claude_feasibility.md)

Tested 2026-12-18 on Windows 11 with Node.js 22.16, Claude Code CLI 2.1.352, Agent SDK 0.3.352 and a Claude subscription login (Team plan). The final `npm run test:claude` run exited 0: 46 passed, 10 inconclusive, 6 unverified (no API in the tested interface), 1 superseded. The `agents` and `parallel` probes ran 3 times each. Offline: `npm test` gave 4 + 32 passed, and `npm run check` gave 0 errors. Earlier runs before the [harness fixes](./claude_harness_fixes.md) gave the same provider results, except where noted in the limitations note.

**The Agent SDK supports the features that Monoflow needs, including the mediated decision workflow (Approach A).** These passed:
- Subscription authentication, model discovery and override, and quota.
- Session persistence, resume, fork and listing by directory.
- Concurrent isolated sessions and interruption.
- Approval and question callbacks.
- Native skill invocation in a gated pipeline, including recovery after a client restart.
- Hooks, a thread-local MCP stage tool and structured output.
- Subagent inspection: IDs, parent link, role, model, instructions and transcripts that an independent client can read.

**Mediated decisions work end to end (F16, F17, F19, F23).**
1. The parent spawned the children, relayed each child's decision (F16 and F17: 3 of 3 runs each) and kept the child IDs.
2. After a client restart, the parent sent feedback with the `SendMessage` tool to the original child ID. That same child returned the new marker (F19: 6 of 6).
3. With two children, only the addressed child received the feedback (F23: 3 of 3).

F20 and F21 were inconclusive in 4 of 6 runs only because the check requires the exact text. The parent wrote "The original alpha reviewer replied: REVISED …", and the transcripts contain the correct marker from the correct child.

**Subagents run in the background, and one request produces several parent turns.** Claude Code started the reviewers as background tasks. The first `result` ("I've started both reviewers…") arrives before any child finishes. Each child completion arrives as a `task_notification`, which starts another parent turn with its own `result`. The SDK reports this lifecycle with `task_started`, `task_notification` and `background_tasks_changed`, and has `stopTask` and a backgrounding request. Monoflow must treat a request as complete only when no task is running, not at the first `result`. This was the cause of the inconsistent F16 and F17 results before the fix.
