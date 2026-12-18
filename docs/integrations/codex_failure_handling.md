---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/providers/codex.ts
---
# Failure handling

[Provider overview](./codex_feasibility.md)

An unknown thread ID returned an RPC error (I03). The offline transport tests verify that the client rejects outstanding work on disconnect and ignores unrelated turns and duplicate completions. They do not simulate a full VS Code crash.
