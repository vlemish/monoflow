---
type: decision
created: 2026-12-19
updated: 2026-12-19
verified: 2026-12-19
sources:
  - package.json
  - scripts/build.mjs
  - test/extension/run.cjs
  - .github/workflows/extension-build-and-test.yml
  - .github/workflows/knowledge.yml
---
# Development and verification

Use strict TypeScript for checking and esbuild for both bundles. A single watch script handles incremental builds. F5 builds before launching the Extension Development Host. Keep Vite confined to Vitest unless the UI requires a separate development server.

Use ESLint and Prettier for consistent checks. Colocate Vitest unit tests with features. Test the packaged VSIX with VS Code Extension Test to catch missing files and runtime compatibility problems. Use temporary databases, mock future provider integrations and leave live provider tests manual. Revisit Playwright when conversations require interaction tests.

GitHub Actions runs on pull requests and pushes to main. The extension workflow checks types, lint, formatting, unit tests, packaging and installed behavior. The knowledge workflow validates the vault independently. Keep package files only for the job lifetime. Publishing and release automation are outside this workflow.

See the [development commands](../../README.md) and [performance measurements](../performance.md).
