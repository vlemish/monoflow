---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/README.md
  - test/sdks-poc/harness/run-claude.mjs
---
# Recorded check matrix (2/2)

[Provider overview](./codex_feasibility.md)

Snapshot of the local runs for CLI 0.163.0. The observed count includes earlier attempts with different prompts or filters. A later targeted diagnostic explained the F08 failures. The original inconclusive labels are preserved in this note.

| ID | Check | Observed / attempts | Latest |
|---|---|---:|---|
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
