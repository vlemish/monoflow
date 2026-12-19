---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/README.md
---
# Codex feasibility for Monoflow

[Issue #1](https://github.com/vlemish/monoflow/issues/1) · Tested 2026-12-18 on Linux with Codex CLI 0.163.0, ChatGPT login and GPT-6 Luna at medium effort.

**Use a persistent local Codex App Server for live work.** A replacement client rejoined an active turn on the same server. A second, independent server could retrieve saved history but did not report the first server's active status. Keep the orchestrator as the user's conversation and expose subagents for inspection. The complete mediated decision round trip still needs verification.

These results describe the [test harness](../../test/sdks-poc/README.md). The [execution coordinator](../components/execution.md) integrates the adapter. The [App Server guide](https://developers.openai.com/codex/app-server/) describes the protocol. The linked topic notes distinguish the observed behavior from the proposed integration.


[See Claude integration findings](./claude_feasibility.md)

## Topics

- [Starting and recovering sessions](codex_starting_and_recovering_sessions.md)
- [Human decisions and agent visibility](codex_human_decisions_and_agent_visibility.md)
- [Skills context and artifacts](codex_skills_context_and_artifacts.md)
- [Accounting and replay](codex_accounting_and_replay.md)
- [Failure handling](codex_failure_handling.md)
- [Reproduce the evidence](codex_reproduce_the_evidence.md)
- [Recorded check matrix 1](codex_recorded_check_matrix_1.md)
- [Recorded check matrix 2](codex_recorded_check_matrix_2.md)
