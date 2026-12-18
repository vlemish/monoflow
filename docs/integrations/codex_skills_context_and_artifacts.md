---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/integration/pipeline.ts
  - test/sdks-poc/integration/mcp.ts
---
# Skills, context and artifacts

[Provider overview](./codex_feasibility.md)

- **Discovery and selection (H01, H04, H10, O01, O03).** Read `skills/list` for the target cwd. Keep source paths and scope because duplicate names appeared. Refresh with `forceReload` after an edit. Send a structured skill input with its name and path. See [Codex skills](https://developers.openai.com/codex/skills/).
- **Workflow (M02, M10, M12, N03, N08).** The [solo fixture](../../test/sdks-poc/integration/pipeline.ts) proposed a word, revised it without writing, restarted the client, resumed, then published the correct stamped artifact after approval. Both subordinate skill paths appeared in commands. Live and stored file-change items contained the patch. Associate changes with the originating turn. Shell edits and concurrent user changes still need separate attribution.
- **Stage tracking (H06, P01, P04).** No dedicated skill start or finish signal appeared. `skills/changed` concerns edits to skill files. A [thread-local MCP tool](../../test/sdks-poc/integration/mcp.ts) returned a structured stage marker in a direct call. Consider explicit stage and decision reporting by the orchestrator. Automatic reporting and hook execution remain unverified.
- **Context (J02, J03, J04, J09, J10, P09).** Non-Git sessions, local AGENTS.md discovery, a referenced file read, structured read actions, selected code supplied as text and schema-constrained output worked. A combined prompt returned valid JSON with incorrect values. Separating the read and selection checks succeeded. Naming a file in the prompt alongside a mention does not prove automatic content injection.
