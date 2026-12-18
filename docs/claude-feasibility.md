# Claude Code feasibility handoff

[Issue #1](https://github.com/vlemish/monoflow/issues/1) · [Codex comparison](codex-feasibility.md) · [Test package](../test/sdks-poc/README.md)

**Live results pending.** The local development environment had no authenticated Claude Code executable on PATH. Test discovery, TypeScript and offline mocks can verify the harness. They cannot establish subscription access, tool behavior or session recovery on Claude.

## Run only Claude checks

Use the local issue branch containing these files. Run from a terminal with Node.js 22+, Git and the user's installed, unmodified Claude Code CLI. The lockfile pins the TypeScript Agent SDK. Do not install a Codex provider or run the combined integration suite for this handoff.

The user requires existing subscription access only. Verify the account has no paid extra usage enabled before sending prompts. Use the CLI's own sign-in flow. Do not supply an API key, bearer token or cloud provider. Do not copy authentication output into the report. The harness checks the [CLI login method](https://code.claude.com/docs/en/cli-reference) and subscription type, but cannot enforce account billing settings. A successful personal experiment does not establish permission to distribute subscription-based integration. Review [Anthropic's product guidance](https://code.claude.com/docs/en/legal-and-compliance) separately.

### Full comparison

```sh
cd test/sdks-poc
npm ci
npm run test:claude
```

After installation, only the last command is needed. It checks subscription login (A02), sends a small echo (A04), then runs the other four basic cases and eleven probe groups. A blocked login or failed echo stops further requests. The full suite consumes subscription usage, including parallel subagents. The CLI may retain session history. Fixture writes stay in temporary directories.

Open the printed `.test-results/claude-run-*/comparison.md`. The adjacent `comparison.json` contains the 63 rows from the [Codex snapshot](codex-feasibility.md) and the current Claude attempts. Each run gets its own directory so previous successes cannot fill gaps. See `claude.md` and `claude.json` alongside it for additional observations, including parent-mediated decisions.

| Exit | Meaning |
|---|---|
| 0 | The experiments completed. Review inconclusive, mixed and unverified rows individually. |
| 1 | A test failed or an expected comparison was missing. Inspect the last group and report. |
| 2 | A prerequisite was blocked. Check the CLI installation and subscription login. |

### Scope of comparison

**56 rows have executable Claude checks.** The labels describe the Codex baseline. Follow the evidence links to see what Claude actually exposed. J10 uses CLAUDE.md, I03 checks an absent session lookup, H04 invokes the local slash command, and H10 starts a fresh query after editing the skill. B05 tries a different listed Haiku or Sonnet family on resume. G08 uses an experimental usage query. E07 requires an SDK interrupt acknowledgement and unsuccessful completion. N03 and N08 require native patch data in addition to a verified file.

**Six rows remain unverified** through the local SDK interface used here. One historical experiment is excluded.

| IDs | Limitation |
|---|---|
| C06-events, C06-status | A new client reading saved history (C06-history) cannot establish attachment to an in-flight query or delivery of its completion event. |
| F08, F08-active, F08-steer | Direct input to an identified child and private steering are outside the tested parent interface. Check F16–F23 separately for the extension's mediated workflow. |
| P05-list | The tested Query interface has no hook listing method. P06 checks actual pre/post hooks. |
| reconnect | The initial Codex stdio proxy experiment was superseded by C06. |

### Optional focused runs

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

The [mediated test](../test/sdks-poc/integration/claude-agents.ts) uses the parent as the only user-facing conversation. It checks [child transcripts](https://code.claude.com/docs/en/agent-sdk/subagents) independently. An answer echoed by the parent alone cannot pass the same-child check. The parallel probe can create more work, so run it last.

## Return the findings

Include the CLI and SDK versions, check IDs, measured outcomes and limitations in this document. Keep private paths and raw logs out of version control. For Approach A, inspect F16 and F17 for relayed decisions, F19 and F21 for same-child revision after restart, F20 for approval, and F23 for isolation. F12 measures actual overlap. If an earlier decision fails, later steps may have no evidence.
