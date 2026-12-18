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
# Scope of comparison

[Claude overview](./claude_feasibility.md)

**56 rows have executable Claude checks.** The labels describe the Codex baseline. Follow the evidence links to see what Claude actually exposed. J10 uses CLAUDE.md, I03 checks an absent session lookup, H04 invokes the local slash command, and H10 starts a fresh query after editing the skill. B05 tries a different listed Haiku or Sonnet family on resume. G08 uses an experimental usage query. E07 requires an SDK interrupt acknowledgement and unsuccessful completion. N03 and N08 require native patch data in addition to a verified file.

**Six rows remain unverified** through the local SDK interface used here. One historical experiment is excluded.

| IDs | Limitation |
|---|---|
| C06-events, C06-status | A new client reading saved history (C06-history) cannot establish attachment to an in-flight query or delivery of its completion event. |
| F08, F08-active, F08-steer | Direct input to an identified child and private steering are outside the tested parent interface. Check F16–F23 separately for the extension's mediated workflow. |
| P05-list | The tested Query interface has no hook listing method. P06 checks actual pre/post hooks. |
| reconnect | The initial Codex stdio proxy experiment was superseded by C06. |
