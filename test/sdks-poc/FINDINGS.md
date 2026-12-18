# Provider findings for issue #1

Initial probes used Codex CLI 0.163.0 with ChatGPT login and GPT-6 Luna at medium effort.
Claude Code was unavailable on PATH. Its mock tests establish adapter behavior only.

| Probe | Codex | Claude |
| --- | --- | --- |
| A02, A04 connect and submit a short request | Passed | Blocked |
| B01 list models | Passed | Blocked |
| H01 discover the three repository skills | Passed | Blocked |
| C04 retrieve the assistant reply from storage | Passed | Blocked |
| C05 start a fresh client and recall a marker | Passed | Blocked |
| D01 text deltas, G01 token counts | Observed in C05 | Unverified |
| Q03 account for usage replay | Verified offline against C05 | Unverified |

C05 reopened a completed conversation. Reattaching while work is running remains unverified.
The guided pipeline still needs native evidence for actual skill delegation, child activity
and pending approvals. A review message alone cannot establish those capabilities.

## Usage after resume

[Selected C05 events](fixtures/events/codex-resume.jsonl) retain the original order,
anonymized identifiers, one text delta per turn and the last-turn token counters.
Codex reported turn id-6 again immediately after resume. Summing all three notifications
would overcount by 15,465 input and 75 output tokens. Within one capture, use the latest
valid sample per thread and turn. The aliases reset per capture, so they cannot deduplicate
records across runs. Parent versus child attribution remains open.

## Active work and delegated review

On Codex 0.163.0 two successive WebSocket clients on one private Unix socket verified
active status, completion of the original turn and recovery of its final reply.
Keep the App Server alive across extension reloads. An independent server did not
show active status in the separate-process check. Forking preserved the reply.
Three simultaneous turns ran in distinct directories and cancellation spared the other two.

The pipeline stopped at the expected review. Child ID, parent linkage, resolved model,
child command history, live child deltas and separate usage notifications were observable.
A second server retrieved the child's proposal. Direct turn/start on that loaded child
returned an RPC error. Role and assigned instructions were inconclusive.

A tool-using turn emitted several different last samples. The simple C05 replay example
above only applies to single-call turns. New reports retain per-thread cumulative counters
separately. These may include prior history. Do not add parent and child totals without
checking attribution, or treat the last sample as a full turn.

Inspection found effort options, default model, non-Git cwd, skill paths, duplicate names,
forced skill refresh, quota windows and hook and MCP listing endpoints. Listing an endpoint
does not establish that a custom extension runs.

The repeated run with multiple source kinds found the external thread by cwd. Both runs
observed child history, streaming and usage. The exact review marker passed once in two
attempts. In the instrumented run, parent totals matched the sum of the parent's own
samples excluding the child. Verify this again across provider versions.

## User intervention

E01, E03, E04 and E10 passed. The app server sent an approval request with the
thread identifier. Reading thread status before replying exposed waitingOnApproval.
Declining prevented a write and accepting the exact allowlisted operation created the
expected file. The clarification probe did not observe the expected blocking question
callback in default mode. Keep conversational review requests separate from tool approval.

## Pipeline and artifacts

A structured skill input in solo mode returned the expected proposal. CHANGE lower
produced revision 2 without a file. After a fresh App Server resumed the conversation,
APPROVE 2 produced the correct artifact and stamp. The patch was present both live
and in the saved approval turn. The server identified the fixture AGENTS.md.
Commands referenced both stage skills, but no dedicated skill lifecycle event was
observed. This run verifies behavior, not automatic stage detection or enforcement.

A thread-scoped local MCP server was discoverable and a direct tool call round-tripped
a structured stage marker. This supports an explicit reporting channel. An orchestrator
would still need to emit the markers. No global configuration was modified.

## Direct steering and workspace input

A second experiment targeted the correct active child turn with turn/steer before
its completion. The server returned an RPC error and the child's message did not
contain the marker. Both direct child control paths tested here failed. Offer child
inspection and route follow-up requests through the parent until direct support is verified.

Setting a model on a turn changed the model returned by thread/resume. A single
combined file and schema prompt produced correct JSON keys but missed the markers.
Separating the file read and schema-constrained selection into two turns verified the
word, the selected text marker, a structured read action and the expected keys.
The file test names the file in the prompt as well as passing a mention. It does not
prove that mentions automatically inject file contents.

The failure and duplicate-completion checks use simulated transports. Native
clarification, pending approval recovery, hook installation, and external control
of standalone CLI sessions remain open.
