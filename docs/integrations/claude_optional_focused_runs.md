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
# Optional focused runs

[Claude overview](./claude_feasibility.md)

`npm test` and `npm run check` are offline. For individual live checks use the following commands. The optional report aggregates these standalone runs separately from the full comparisons.

```sh
npm run test:claude:preflight
npm run test:claude:basic -- -t C05
npm run test:claude:probes -- -t '^agents$'
npm run test:claude:report
```

| Experiment | Evidence to look for |
|---|---|
| C04 and C05 | An assistant reply in saved history and recall of a random marker after a fresh client resumes. |
| inspection and model | Model metadata, default and override, quota, local instructions, skill refresh, duplicate sources and agent definitions. |
| command | Exact command callback, runtime approval state and independent status lookup. All commands are denied. |
| lifecycle | Overlapping sessions in three directories, interruption of one query, two isolated replies, text deltas, token counters, session listing, fork history, unknown ID and a second client's history read. |
| context | Correct file and selection markers, pre/post read hooks and structured output fields. |
| permissions and clarification | A denied write leaves no file, a permitted write contains the exact marker, and the model returns the answer supplied through the question callback. |
| pipeline | Solo skill orchestration pauses for review, handles a revision, resumes with a new client, and produces the stamped artifact only after approval. Check stage tool calls separately. |
| mcp | A local fixture tool receives a random stage and the correlated tool result returns it. |
| agents | A child requests a decision. The parent relays it, restarts, forwards a new marker to the same child and returns that child's approved result. |
| parallel | Two distinct child transcripts contain separate decisions. Check overlapping lifetimes and whether only the intended child returns the revision marker. |

The [mediated test](../../test/sdks-poc/integration/claude-agents.ts) uses the parent as the only user-facing conversation. It checks [child transcripts](https://code.claude.com/docs/en/agent-sdk/subagents) independently. An answer echoed by the parent alone cannot pass the same-child check. The parallel probe can create more work, so run it last.
