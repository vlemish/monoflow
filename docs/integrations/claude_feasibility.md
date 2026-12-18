---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/README.md
  - test/sdks-poc/harness/run-claude.mjs
---
# Claude integration findings

[Issue #1](https://github.com/vlemish/monoflow/issues/1) · [Test package](../../test/sdks-poc/README.md)

Tested 2026-12-18 on Windows 11 with Claude Code CLI 2.1.352 and Agent SDK 0.3.352 using a Team subscription. The final live run exited 0: 46 passed, 10 inconclusive, 6 unverified and 1 superseded. Approach A mediated decisions passed end to end. In-flight reattachment remains an accepted limitation; persisted stages and recovery are described in the linked findings.


[See Codex integration findings](./codex_feasibility.md)

## Topics

- [Mediated decisions](claude_mediated_decisions.md)
- [Limitations](claude_limitations.md)
- [Final run matrix](claude_final_run_matrix.md)
- [Harness fixes](claude_harness_fixes.md)
- [Run only checks](claude_run_only_claude_checks.md)
- [Full comparison](claude_full_comparison.md)
- [Scope of comparison](claude_scope_of_comparison.md)
- [Optional focused runs](claude_optional_focused_runs.md)
- [Return the findings](claude_return_the_findings.md)
