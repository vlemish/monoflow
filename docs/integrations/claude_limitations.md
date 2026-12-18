---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/integration/claude-lifecycle.ts
---
# Limitations

[Claude overview](./claude_feasibility.md)

**Gaps:**
1. **No reattachment to an in-flight turn (C06-events, C06-status). Accepted, not a blocker.** The SDK starts the CLI as a child process of the caller. A new client can resume saved history (C05, C06-history), but it cannot join a turn that is still running. Assumption: if the extension host restarts, the running turn, its background children and any open permission callback are lost, and only saved turns can be recovered. Codex avoids this with a persistent App Server.

   This is acceptable for orchestrator-style pipelines and for plain sessions. Pipeline state lives in artifacts on disk, and stage boundaries are turn boundaries, so a restart loses at most the running stage (M12 recovered a pending review after a fresh client). A plain session behaves like the CLI, where closing it during a turn loses that turn. Conditions:
   - Store approvals and decisions in artifacts, not only in callbacks. A permission prompt that is open during a restart is asked again.
   - Tolerate half-finished stages. Files written before the interruption stay on disk, and nothing is rolled back. Detect this with the workflow's fingerprint and `STALE` rules.
   - After a restart, show the turn as interrupted, not running. Detect it from `unfinished_at_resume` or from a turn without a result, and offer to continue.

   The remaining cost is the time and usage of the interrupted stage. If long stages are interrupted often, add a sidecar process that owns the `Query` objects and outlives the extension host. This can be added later without changing the design.
2. **No direct input from the host to a child (F08).** The host can address only the parent. Targeted feedback works through the parent's `SendMessage` ([mediated decisions](./claude_mediated_decisions.md)), so this does not block Approach A.
3. **No skill lifecycle event (H06) and no native patch for created files (N03, N08).** Track stages with the MCP stage tool (P01–P04 passed), `Skill` tool calls (M02 passed) or hooks (P06 passed). Assumption: N03 and N08 fail because the fixture creates a new file, and `Write` on a new file carries no `structuredPatch`. Retest with an edit to an existing file.
4. **Smaller open items.** B02: input modalities are not exposed. O03: same-name skills are collapsed to 1 row. E10 and C09: no pending-approval state is visible during the callback. F06: child text deltas are not linked to the Agent call. G06: parent result totals do not equal the sum of the parent's own samples. P07: the Agent start and stop hooks were inconsistent between runs.

**Minimum CLI version.** With SDK 0.3.352, MCP servers fail on CLI versions older than 2.1.326 ("too old to read MCP servers over stdin"). Run A with CLI 2.1.280 failed the MCP probe for this reason. Monoflow must check the installed CLI version, or set `mcpServersDelivery: 'argv'`, which exposes server env and headers on the command line.
