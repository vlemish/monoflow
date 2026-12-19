---
type: decision
created: 2026-12-19
updated: 2026-12-19
verified: 2026-12-19
sources:
  - src/extension.ts
  - src/shared/protocol.ts
  - webview/main.tsx
  - webview/style.css
---
# Navigation and communication

## Foundation

Use a native TreeView for keyboard navigation and standard VS Code styling. Use Preact with TypeScript and plain themed CSS for interactive editors. Preact provides components and hooks with a small runtime and direct esbuild support. Reconsider the framework early if compatibility or rendering costs become a problem.

The panel exchanges ready, acknowledge, connected, snapshot and conversation messages over native postMessage. Validate both directions against shared Zod schemas. Keep the protocol independent of Preact and provider SDKs. Use the built-in panel lifecycle to release hidden UI resources. See the [sequence diagram](../architecture.md).

## Conversation editors

Use one editor per task. Reveal the existing tab on reopen and allow different tasks side by side. The host owns tasks, execution, approvals and durable drafts. The panel owns immediate typing, selection and scroll position. Save drafts incrementally and restore the reading position on reopen.

Send a fresh snapshot on connection. Use request IDs to correlate commands and responses. Batch streaming updates to visible panels. Let native commands call application services directly. Use Preact hooks first and add Signals for measured update bottlenecks. Defer a global frontend store and RPC dependency until the protocol requires them.
