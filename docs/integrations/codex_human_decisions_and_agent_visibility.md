---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/integration/agents.ts
  - test/sdks-poc/integration/permissions.ts
---
# Human decisions and agent visibility

[Provider overview](./codex_feasibility.md)

| Evidence | Observed behavior | Product implication |
|---|---|---|
| E01, E03, E04, E10 | Command approval generated a server request and `waitingOnApproval`. Decline prevented the write. Accept created the expected file. | Surface the request on the owning task and answer its original RPC ID. The test's narrow allowlist is fixture-only. |
| E05 | The default-mode question experiment did not demonstrate the expected answer callback. | Track tool approval, conversational review and clarification independently. A quiet stream does not prove that input is needed. |
| F03, F04, F06, F10, F11, L02, L07 | Child identifiers, parent links, model, live deltas, command history and the child's proposal were visible. A new server read the child transcript. | Build the tree from child IDs and `parentThreadId`. Load the child's own history. Show a fallback label when role or original assignment is missing. |
| F08 | The server rejected both a new child turn and steering an active child. A separate diagnostic returned RPC -32600 for both, explicitly disallowing direct input to multi-agent v2 subagents. | Keep the parent as mediator. Do not expose a direct child composer for this runtime. See the [subagent guide](https://developers.openai.com/codex/subagents/). |

**Approach A remains partially verified.** The delegated proposal reached the parent and the exact review marker appeared in one of two runs. The separate solo pipeline recovered a pending decision. Neither result proves that the parent routes feedback to the same child after restart. Test a private marker, a revision, approval, the original child ID and concurrent decisions before promising that behavior.
