---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/README.md
  - test/sdks-poc/harness/run-claude.mjs
---
# Run only Claude checks

[Claude overview](./claude_feasibility.md)

Use the local issue branch containing these files. Run from a terminal with Node.js 22+, Git and the user's installed, unmodified Claude Code CLI. The lockfile pins the TypeScript Agent SDK. Do not install a Codex provider or run the combined integration suite for this handoff.

The user requires existing subscription access only. Verify the account has no paid extra usage enabled before sending prompts. Use the CLI's own sign-in flow. Do not supply an API key, bearer token or cloud provider. Do not copy authentication output into the report. The harness checks the [CLI login method](https://code.claude.com/docs/en/cli-reference) and subscription type, but cannot enforce account billing settings. A successful personal experiment does not establish permission to distribute subscription-based integration. Review [Anthropic's product guidance](https://code.claude.com/docs/en/legal-and-compliance) separately.
