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
