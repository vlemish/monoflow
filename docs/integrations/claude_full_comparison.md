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
# Full comparison

Review [login prerequisites and usage safety](./claude_run_only_claude_checks.md) before running live checks.

[Claude overview](./claude_feasibility.md)

```sh
cd test/sdks-poc
npm ci
npm run test:claude
```

After installation, only the last command is needed. It checks subscription login (A02), sends a small echo (A04), then runs the other four basic cases and eleven probe groups. A blocked login or failed echo stops further requests. The full suite consumes subscription usage, including parallel subagents. The CLI may retain session history. Fixture writes stay in temporary directories.

Open the printed `.test-results/claude-run-*/comparison.md`. The adjacent `comparison.json` contains the 63 rows from the [Codex snapshot](codex_feasibility.md) and the current Claude attempts. Each run gets its own directory so previous successes cannot fill gaps. See `claude.md` and `claude.json` alongside it for additional observations, including parent-mediated decisions.

| Exit | Meaning |
|---|---|
| 0 | The experiments completed. Review inconclusive, mixed and unverified rows individually. |
| 1 | A test failed or an expected comparison was missing. Inspect the last group and report. |
| 2 | A prerequisite was blocked. Check the CLI installation and subscription login. |
