---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/README.md
  - test/sdks-poc/harness/run-claude.mjs
---
# Recorded check matrix (1/2)

[Provider overview](./codex_feasibility.md)

Snapshot of the local runs for CLI 0.163.0. The observed count includes earlier attempts with different prompts or filters. A later targeted diagnostic explained the F08 failures. The original inconclusive labels are preserved in this note.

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
