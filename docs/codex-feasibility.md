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

Resume replayed an earlier usage notification. In C05, adding that duplicate would have overstated usage by 15,465 input tokens and 75 output tokens. A tool-heavy turn also produced several distinct last-call samples. Summing notifications can overcount, while keeping just the last call can undercount. Use cumulative snapshots, retain a baseline for already-started sessions, and handle resets before calculating deltas. The [replay fixture](../test/sdks-poc/fixtures/events/codex-resume.jsonl) uses aliases local to one capture.

## Failure handling

An unknown thread ID returned an RPC error (I03). The offline transport tests verify that the client rejects outstanding work on disconnect and ignores unrelated turns and duplicate completions. They do not simulate a full VS Code crash.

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

## Recorded check matrix

Snapshot of the local runs for CLI 0.163.0. The observed count includes earlier attempts with different prompts or filters. A later targeted diagnostic explained the F08 failures. The original inconclusive labels are preserved below.

| ID | Check | Observed / attempts | Latest |
|---|---|---:|---|
| A02 | Connect subscription preflight | 2/2 | passed |
| A04 | Send one random echo | 1/1 | passed |
| B01 | Models | 2/2 | passed |
| B02 | Efforts and input modalities | 1/1 | passed |
| B03 | Default model identified | 1/1 | passed |
| B05 | Turn model override reflected by resume | 2/2 | passed |
| C04 | History of one random echo | 1/1 | passed |
| C05 | Resume after close and recreate | 1/1 | passed |
| C06-events | Same turn completion delivered to new client | 1/1 | passed |
| C06-history | Recovered final message from original thread | 1/1 | passed |
| C06-status | Second client joined active thread after first disconnected | 1/1 | passed |
| C08 | Independent server finds persisted thread by cwd | 1/2 | passed |
| C09 | Independent server sees active status during turn | 0/2 | inconclusive |
| C13 | Fork retains assistant message | 2/2 | passed |
| E01 | Structured command approval | 2/2 | passed |
| E03 | Narrowly approved fixture write | 1/2 | passed |
| E04 | Rejected fixture write | 2/2 | passed |
| E05 | Question callback and supplied answer | 0/1 | inconclusive |
| E07 | Interrupted turn confirmed by provider | 2/2 | passed |
| E10 | Runtime waitingOnApproval during callback | 2/2 | passed |
| F03 | Child ID in parent history | 2/2 | passed |
| F04 | Parent relationship in child metadata | 2/2 | passed |
| F06 | Child deltas delivered to parent client | 2/2 | passed |
| F08 | Direct child turn with independent marker | 0/2 | inconclusive |
| F08-active | Private marker returned in child assistant message | 0/1 | inconclusive |
| F08-steer | Targeted steering accepted during child turn | 0/1 | inconclusive |
| F10 | Proposal in child transcript | 2/2 | passed |
| F11 | Independent app server can read child proposal | 2/2 | passed |
| G04 | Context window metadata | 1/1 | passed |
| G05 | Separate parent and child usage events | 2/2 | passed |
| G06 | Parent total equals its own observed samples with distinct child usage | 1/1 | passed |
| G08 | Quota usage and reset time | 1/1 | passed |
| H01 | Discover all fixture skills | 2/2 | passed |
| H04 | Structured skill input and proposal | 1/1 | passed |
| H06 | Dedicated skill lifecycle notification | 0/1 | inconclusive |
| H10 | Explicit refresh sees edited metadata | 1/1 | passed |
| I03 | Unknown thread rejected by RPC | 1/1 | passed |
| J02 | Non-Git thread with requested cwd | 1/1 | passed |
| J03 | Referenced workspace file read | 1/1 | passed |
| J04 | Selection included as text | 1/2 | passed |
| J05 | Combined file, selection and schema prompt (superseded by J03 and J04) | 0/1 | inconclusive |
| J09 | Structured read command action | 1/2 | passed |
| J10 | Loaded local AGENTS.md | 1/1 | passed |
| K05 | Three turns started before first completion | 2/2 | passed |
| K07 | Other two replies isolated | 2/2 | passed |
| L01 | Child role | 0/2 | inconclusive |
| L02 | Resolved model on child activity | 2/2 | passed |
| L03 | Assigned instructions | 0/2 | inconclusive |
| L07 | Child command history | 2/2 | passed |
| M02-read | Both stage instruction files referenced in commands | 1/1 | passed |
| M07 | Correct proposal at approval gate | 1/2 | inconclusive |
| M10 | Revised proposal without publication | 1/1 | passed |
| M12 | Recovered pending review and published approved revision | 1/1 | passed |
| N03 | Live result path and patch | 1/1 | passed |
| N08 | Patch retained in approval turn history | 1/1 | passed |
| O01 | Repository skill source and description | 1/1 | passed |
| O03 | Same-name duplicate sources visible | 1/1 | passed |
| P01 | Thread-local MCP server and tool visible | 1/1 | passed |
| P01-list | MCP server listing endpoint | 1/1 | passed |
| P04 | Structured stage marker returned via MCP | 1/1 | passed |
| P05-list | Hook listing endpoint | 1/1 | passed |
| P09 | Schema-constrained output keys | 2/2 | passed |
| reconnect | Initial stdio proxy handshake (superseded by C06) | 0/1 | failed |
