# Claude Code feasibility handoff

[Issue #1](https://github.com/vlemish/monoflow/issues/1) · [Codex comparison](codex-feasibility.md) · [Test package](../test/sdks-poc/README.md)

## Findings

Tested 2026-12-18 on Windows 11 with Node.js 22.16, Claude Code CLI 2.1.352, Agent SDK 0.3.352 and a Claude subscription login (Team plan). The final `npm run test:claude` run exited 0: 46 passed, 10 inconclusive, 6 unverified (no API in the tested interface), 1 superseded. The `agents` and `parallel` probes ran 3 times each. Offline: `npm test` gave 4 + 32 passed, and `npm run check` gave 0 errors. Earlier runs before the [harness fixes](#harness-fixes) gave the same provider results, except where noted below.

**The Agent SDK supports the features that Monoflow needs, including the mediated decision workflow (Approach A).** These passed:
- Subscription authentication, model discovery and override, and quota.
- Session persistence, resume, fork and listing by directory.
- Concurrent isolated sessions and interruption.
- Approval and question callbacks.
- Native skill invocation in a gated pipeline, including recovery after a client restart.
- Hooks, a thread-local MCP stage tool and structured output.
- Subagent inspection: IDs, parent link, role, model, instructions and transcripts that an independent client can read.

**Mediated decisions work end to end (F16, F17, F19, F23).**
1. The parent spawned the children, relayed each child's decision (F16 and F17: 3 of 3 runs each) and kept the child IDs.
2. After a client restart, the parent sent feedback with the `SendMessage` tool to the original child ID. That same child returned the new marker (F19: 6 of 6).
3. With two children, only the addressed child received the feedback (F23: 3 of 3).

F20 and F21 were inconclusive in 4 of 6 runs only because the check requires the exact text. The parent wrote "The original alpha reviewer replied: REVISED …", and the transcripts contain the correct marker from the correct child.

**Subagents run in the background, and one request produces several parent turns.** Claude Code started the reviewers as background tasks. The first `result` ("I've started both reviewers…") arrives before any child finishes. Each child completion arrives as a `task_notification`, which starts another parent turn with its own `result`. The SDK reports this lifecycle with `task_started`, `task_notification` and `background_tasks_changed`, and has `stopTask` and a backgrounding request. Monoflow must treat a request as complete only when no task is running, not at the first `result`. This was the cause of the inconsistent F16 and F17 results before the fix.

**Gaps:**
1. **No reattachment to an in-flight turn (C06-events, C06-status). Accepted, not a blocker.** The SDK starts the CLI as a child process of the caller. A new client can resume saved history (C05, C06-history), but it cannot join a turn that is still running. Assumption: if the extension host restarts, the running turn, its background children and any open permission callback are lost, and only saved turns can be recovered. Codex avoids this with a persistent App Server.

   This is acceptable for orchestrator-style pipelines and for plain sessions. Pipeline state lives in artifacts on disk, and stage boundaries are turn boundaries, so a restart loses at most the running stage (M12 recovered a pending review after a fresh client). A plain session behaves like the CLI, where closing it during a turn loses that turn. Conditions:
   - Store approvals and decisions in artifacts, not only in callbacks. A permission prompt that is open during a restart is asked again.
   - Tolerate half-finished stages. Files written before the interruption stay on disk, and nothing is rolled back. Detect this with the workflow's fingerprint and `STALE` rules.
   - After a restart, show the turn as interrupted, not running. Detect it from `unfinished_at_resume` or from a turn without a result, and offer to continue.

   The remaining cost is the time and usage of the interrupted stage. If long stages are interrupted often, add a sidecar process that owns the `Query` objects and outlives the extension host. This can be added later without changing the design.
2. **No direct input from the host to a child (F08).** The host can address only the parent. Targeted feedback works through the parent's `SendMessage` (see above), so this does not block Approach A.
3. **No skill lifecycle event (H06) and no native patch for created files (N03, N08).** Track stages with the MCP stage tool (P01–P04 passed), `Skill` tool calls (M02 passed) or hooks (P06 passed). Assumption: N03 and N08 fail because the fixture creates a new file, and `Write` on a new file carries no `structuredPatch`. Retest with an edit to an existing file.
4. **Smaller open items.** B02: input modalities are not exposed. O03: same-name skills are collapsed to 1 row. E10 and C09: no pending-approval state is visible during the callback. F06: child text deltas are not linked to the Agent call. G06: parent result totals do not equal the sum of the parent's own samples. P07: the Agent start and stop hooks were inconsistent between runs.

**Minimum CLI version.** With SDK 0.3.352, MCP servers fail on CLI versions older than 2.1.326 ("too old to read MCP servers over stdin"). Run A with CLI 2.1.280 failed the MCP probe for this reason. Monoflow must check the installed CLI version, or set `mcpServersDelivery: 'argv'`, which exposes server env and headers on the command line.

### Final run matrix

| Claude outcome | IDs |
|---|---|
| passed | A02, A04, B01, B03, B05, C04, C05, C06-history, C08, C13, E01, E03, E04, E05, E07, F03, F04, F10, F11, F12, F16, F17, F19, F23, G04, G05, G08, H01, H04, H10, I03, J02, J03, J04, J05, J09, J10, K05, K07, L01, L02, L03, L07, M07, M10, M12, O01, P01, P01-list, P04, P09 |
| passed and inconclusive (exact-text check) | F20, F21 |
| inconclusive | B02, C09, E10, F06, G06, H06, M02-read, N03, N08, O03 |
| unverified (no API in the tested interface) | C06-events, C06-status, F08, F08-active, F08-steer, P05-list |
| superseded | reconnect |

Additional observations outside the Codex matrix passed: B02-effort, C04-independent, D01, F01, G01, M02, N01, P03 and P06.

### Harness fixes

These Windows and timing problems were fixed in `test/sdks-poc` before the final run:

| Problem | Effect before the fix | Fix |
|---|---|---|
| `providers/claude.ts` used the first line of `where claude`, which is the npm shim without an extension. Node cannot start it. | A02 was reported as blocked, and no checks ran. | On win32, select the `.exe` entry. A unit test covers it. Note: on this machine the first `.exe` on PATH was an old WinGet install (2.1.92), so put the intended CLI first on PATH. |
| The temporary fixture directory was still locked by the exiting CLI (EBUSY). The error was thrown in `finally`. | Three probe groups failed, and their observations were missing from `comparison.md`. | `rmSync` retries, cleanup failures only log a warning, and evidence is written before cleanup. |
| `run()` returned at the first `result`. | Relayed child decisions arriving in later parent turns were missed (F16, F17, F19–F23). | Keep reading while tasks are running, or while a task notification is being answered. Return every parent turn in `turns`. A unit test covers it. |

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
