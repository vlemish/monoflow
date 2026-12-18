# Codex feasibility for Monoflow

[Issue #1](https://github.com/vlemish/monoflow/issues/1) · Tested 2026-12-18 on Linux with Codex CLI 0.163.0, ChatGPT login and GPT-6 Luna at medium effort.

**Use a persistent local Codex App Server for live work.** A replacement client rejoined an active turn on the same server. A second, independent server could retrieve saved history but did not report the first server's active status. Keep the orchestrator as the user's conversation and expose subagents for inspection. The complete mediated decision round trip still needs verification.

These results describe the [test harness](../test/sdks-poc/README.md). No production extension integration has been implemented. The [App Server guide](https://developers.openai.com/codex/app-server/) describes the protocol. The tables below distinguish the observed behavior from the proposed integration.

## Starting and recovering sessions

| Evidence | What worked | How Monoflow can use it |
|---|---|---|
| A02, A04 | Authenticated requests worked with the user's existing ChatGPT login. | Launch the unmodified CLI. Exchange `initialize` and `initialized`, call `account/read` and require ChatGPT authentication. Keep credential handling in Codex. |
| B01–B03, B05 | The catalog exposed the default model, input modalities and reasoning effort options. A turn override was reflected on resume. | Populate selectors from `model/list`. Set model and effort on `turn/start`. Save the effective values. |
| C04, C05, C13 | Stored replies survived a client and server restart. A fork retained the original reply. | Persist the provider thread ID and working directory with each task. Use `thread/read` with turns for short histories, `thread/resume` to continue, and `thread/fork` to branch. Test pagination before supporting large transcripts. |
| C06 | A fresh client saw the original active thread, received completion for the same turn ID and recovered the final text. | Keep the server outside the extension host lifetime. Reconnect over a private local socket, resume by ID, reconcile history with live events and deduplicate by thread, turn and item. |
| C08, C09 | A second server found persisted work after widening source filters. It did not see active status in two runs. | Filter `thread/list` by cwd and relevant source kinds. Do not show a stored conversation as live solely because it is listed. These were separate App Server processes, not a test of attaching to the official IDE extension. |
| K05, K07, E07 | Three turns overlapped in distinct directories. Interrupting one left the other replies intact. | Route events by thread and turn. Send `turn/interrupt` with both IDs and wait for the interrupted terminal status. |

The successful [reconnection test](../test/sdks-poc/integration/reconnect.ts) ran
`codex app-server --listen unix:///path/to/private.sock` and connected two successive WebSocket clients.
An earlier stdio proxy attempt timed out during initialization. Ordinary stdio still worked for single-client tests.
Windows transport, gap-free replay, recovery during a pending approval and continuation after a server crash remain open.

## Human decisions and agent visibility

| Evidence | Observed behavior | Product implication |
|---|---|---|
| E01, E03, E04, E10 | Command approval generated a server request and `waitingOnApproval`. Decline prevented the write. Accept created the expected file. | Surface the request on the owning task and answer its original RPC ID. The test's narrow allowlist is fixture-only. |
| E05 | The default-mode question experiment did not demonstrate the expected answer callback. | Track tool approval, conversational review and clarification independently. A quiet stream does not prove that input is needed. |
| F03, F04, F06, F10, F11, L02, L07 | Child identifiers, parent links, model, live deltas, command history and the child's proposal were visible. A new server read the child transcript. | Build the tree from child IDs and `parentThreadId`. Load the child's own history. Show a fallback label when role or original assignment is missing. |
| F08 | The server rejected both a new child turn and steering an active child. A separate diagnostic returned RPC -32600 for both, explicitly disallowing direct input to multi-agent v2 subagents. | Keep the parent as mediator. Do not expose a direct child composer for this runtime. See the [subagent guide](https://developers.openai.com/codex/subagents/). |

**Approach A remains partially verified.** The delegated proposal reached the parent and the exact review marker appeared in one of two runs. The separate solo pipeline recovered a pending decision. Neither result proves that the parent routes feedback to the same child after restart. Test a private marker, a revision, approval, the original child ID and concurrent decisions before promising that behavior.

## Skills, context and artifacts

- **Discovery and selection (H01, H04, H10, O01, O03).** Read `skills/list` for the target cwd. Keep source paths and scope because duplicate names appeared. Refresh with `forceReload` after an edit. Send a structured skill input with its name and path. See [Codex skills](https://developers.openai.com/codex/skills/).
- **Workflow (M02, M10, M12, N03, N08).** The [solo fixture](../test/sdks-poc/integration/pipeline.ts) proposed a word, revised it without writing, restarted the client, resumed, then published the correct stamped artifact after approval. Both subordinate skill paths appeared in commands. Live and stored file-change items contained the patch. Associate changes with the originating turn. Shell edits and concurrent user changes still need separate attribution.
- **Stage tracking (H06, P01, P04).** No dedicated skill start or finish signal appeared. `skills/changed` concerns edits to skill files. A [thread-local MCP tool](../test/sdks-poc/integration/mcp.ts) returned a structured stage marker in a direct call. Consider explicit stage and decision reporting by the orchestrator. Automatic reporting and hook execution remain unverified.
- **Context (J02, J03, J04, J09, J10, P09).** Non-Git sessions, local AGENTS.md discovery, a referenced file read, structured read actions, selected code supplied as text and schema-constrained output worked. A combined prompt returned valid JSON with incorrect values. Separating the read and selection checks succeeded. Naming a file in the prompt alongside a mention does not prove automatic content injection.

## Accounting and replay

Use `thread/tokenUsage/updated` with the owning thread ID. Keep cumulative counters per thread and the context window separately. `account/rateLimits/read` exposed quota usage and reset time. In one instrumented run the parent total matched the parent's own samples, excluding a child whose usage was separately visible. Recheck attribution for nested agents and other versions.

Resume replayed an earlier usage notification. A tool-heavy turn also produced several distinct last-call samples. Summing notifications can overcount, while keeping just the last call can undercount. Use cumulative snapshots, retain a baseline for already-started sessions, and handle resets before calculating deltas. The [replay fixture](../test/sdks-poc/fixtures/events/codex-resume.jsonl) uses aliases local to one capture.

## Reproduce the evidence

From `test/sdks-poc` with Node.js 22+ and Git, install with `npm ci`. Offline checks and type checks use `npm test` and `npm run check`. All live commands below require the user's authenticated Codex CLI. Prompting consumes subscription usage.

```sh
npm run test:codex -- -t 'A02|B01|H01'
npm run test:codex
npm run test:probes -- -t 'inspection|lifecycle|reconnect'
npm run test:probes -- -t 'agents|steer|permissions|clarification'
npm run test:probes -- -t 'pipeline|context|mcp'
npm run test:report
```

Read `.test-results/codex.md` and the linked per-run records. Completion of an exploratory test means it recorded observations. Inspect each outcome. The original local report contained 63 check labels, with 52 latest passes, 10 inconclusive results and the earlier proxy failure. These include retries and superseded checks. They are not a percentage of product requirements.
