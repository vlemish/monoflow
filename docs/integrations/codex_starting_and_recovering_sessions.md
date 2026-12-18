---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/integration/reconnect.ts
  - test/sdks-poc/integration/lifecycle.ts
---
# Starting and recovering sessions

[Provider overview](./codex_feasibility.md)

| Evidence | What worked | How Monoflow can use it |
|---|---|---|
| A02, A04 | Authenticated requests worked with the user's existing ChatGPT login. | Launch the unmodified CLI. Exchange `initialize` and `initialized`, call `account/read` and require ChatGPT authentication. Keep credential handling in Codex. |
| B01–B03, B05 | The catalog exposed the default model, input modalities and reasoning effort options. A turn override was reflected on resume. | Populate selectors from `model/list`. Set model and effort on `turn/start`. Save the effective values. |
| C04, C05, C13 | Stored replies survived a client and server restart. A fork retained the original reply. | Persist the provider thread ID and working directory with each task. Use `thread/read` with turns for short histories, `thread/resume` to continue, and `thread/fork` to branch. Test pagination before supporting large transcripts. |
| C06 | A fresh client saw the original active thread, received completion for the same turn ID and recovered the final text. | Keep the server outside the extension host lifetime. Reconnect over a private local socket, resume by ID, reconcile history with live events and deduplicate by thread, turn and item. |
| C08, C09 | A second server found persisted work after widening source filters. It did not see active status in two runs. | Filter `thread/list` by cwd and relevant source kinds. Do not show a stored conversation as live solely because it is listed. These were separate App Server processes, not a test of attaching to the official IDE extension. |
| K05, K07, E07 | Three turns overlapped in distinct directories. Interrupting one left the other replies intact. | Route events by thread and turn. Send `turn/interrupt` with both IDs and wait for the interrupted terminal status. |

The successful [reconnection test](../../test/sdks-poc/integration/reconnect.ts) ran
`codex app-server --listen unix:///path/to/private.sock` and connected two successive WebSocket clients.
An earlier stdio proxy attempt timed out during initialization. Ordinary stdio still worked for single-client tests.
Windows transport, gap-free replay, recovery during a pending approval and continuation after a server crash remain open.
