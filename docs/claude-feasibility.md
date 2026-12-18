# Claude Code feasibility handoff

[Issue #1](https://github.com/vlemish/monoflow/issues/1) · [Codex comparison](codex-feasibility.md) · [Test package](../test/sdks-poc/README.md)

**Live results pending.** The local development environment had no authenticated Claude Code executable on PATH. Test discovery, TypeScript and offline mocks can verify the harness. They cannot establish subscription access, tool behavior or session recovery on Claude.

## Run only Claude checks

Use the local issue branch containing these files. Run from a terminal with Node.js 22+, Git and the user's installed, unmodified Claude Code CLI. The lockfile pins the TypeScript Agent SDK. Do not install a Codex provider or run the combined integration suite for this handoff.

The user requires existing subscription access only. Verify the account has no paid extra usage enabled before sending prompts. Use the CLI's own sign-in flow. Do not supply an API key, bearer token or cloud provider. Do not copy authentication output into the report. The harness checks the [CLI login method](https://code.claude.com/docs/en/cli-reference) and subscription type, but cannot enforce account billing settings. A successful personal experiment does not establish permission to distribute subscription-based integration. Review [Anthropic's product guidance](https://code.claude.com/docs/en/legal-and-compliance) separately.

### 1. Install and verify without model turns

```sh
cd test/sdks-poc
npm ci
npm run check
npm test
npm run test:claude:preflight
npm run test:claude:probes -- -t inspection
```

Check A02 for a real pass. If blocked, stop and report the prerequisite. CLI authentication, B01 model discovery and H01 fixture skill discovery are distinct checks. The inspection probe also checks agent definitions and whether a fresh query observes changed skill metadata.

### 2. Confirm one small subscription request

```sh
npm run test:claude -- -t A04 --reporter=verbose
```

If the request fails, stop before running larger tests. Do not change authentication methods. A skipped test is not a pass.

### 3. Run the remaining experiments selectively

These commands consume subscription usage. Run each group once. Use a single test name to repeat a specific finding. The pipeline and permission probes write only in disposable fixture directories. The CLI may retain its own conversation history.

```sh
npm run test:claude -- -t 'C04|C05' --reporter=verbose
npm run test:claude:probes -- -t 'lifecycle|context'
npm run test:claude:probes -- -t 'permissions|clarification'
npm run test:claude:probes -- -t 'pipeline|mcp'
npm run test:claude:probes -- -t '^agents$'
npm run test:claude:probes -- -t '^parallel$'
npm run test:claude:report
```

| Experiment | Evidence to look for |
|---|---|
| C04 and C05 | An assistant reply in saved history and recall of a random marker after a fresh client resumes. |
| lifecycle | Overlapping sessions in three directories, interruption of one query, two isolated replies, text deltas, token counters, session listing and a second client's history read. |
| context | Correct file and selection markers, pre/post read hooks and structured output fields. |
| permissions and clarification | A denied write leaves no file, a permitted write contains the exact marker, and the model returns the answer supplied through the question callback. |
| pipeline | Solo skill orchestration pauses for review, handles a revision, resumes with a new client, and produces the stamped artifact only after approval. Check stage tool calls separately. |
| mcp | A local fixture tool receives a random stage and the correlated tool result returns it. |
| agents | A child requests a decision. The parent relays it, restarts, forwards a new marker to the same child and returns that child's approved result. |
| parallel | Two distinct child transcripts contain separate decisions. Check overlapping lifetimes and whether only the intended child returns the revision marker. |

The [mediated test](../test/sdks-poc/integration/claude-agents.ts) uses the parent as the only user-facing conversation. It checks [child transcripts](https://code.claude.com/docs/en/agent-sdk/subagents) independently. An answer echoed by the parent alone cannot pass the same-child check. The parallel probe can create more work, so run it last.

## Return the findings

Read `.test-results/claude.md` and `.test-results/claude.json` plus the relevant per-run summaries. The CLI lists experimental outcomes as observed or unverified. A green test runner can include inconclusive observations. Report the CLI and SDK versions, check IDs, observed behavior, reproducible failures, limitations and fallback options. Keep local logs and private paths out of version control.

Update this document with the measured results. Distinguish fresh-client resume from reattaching to a live process. Closing an SDK query tests cancellation at the client boundary. It does not establish provider-process termination. Live daemon attachment, pending approval recovery, automatic pipeline detection, and parent-versus-child token aggregation require separate evidence.
