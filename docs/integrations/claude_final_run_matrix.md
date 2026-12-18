---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/README.md
  - test/sdks-poc/harness/run-claude.mjs
---
# Final run matrix

[Claude overview](./claude_feasibility.md)

| Claude outcome | IDs |
|---|---|
| passed | A02, A04, B01, B03, B05, C04, C05, C06-history, C08, C13, E01, E03, E04, E05, E07, F03, F04, F10, F11, F12, F16, F17, F19, F23, G04, G05, G08, H01, H04, H10, I03, J02, J03, J04, J05, J09, J10, K05, K07, L01, L02, L03, L07, M07, M10, M12, O01, P01, P01-list, P04, P09 |
| passed and inconclusive (exact-text check) | F20, F21 |
| inconclusive | B02, C09, E10, F06, G06, H06, M02-read, N03, N08, O03 |
| unverified (no API in the tested interface) | C06-events, C06-status, F08, F08-active, F08-steer, P05-list |
| superseded | reconnect |

Additional observations outside the Codex matrix passed: B02-effort, C04-independent, D01, F01, G01, M02, N01, P03 and P06.
