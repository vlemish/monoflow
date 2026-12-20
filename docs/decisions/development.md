---
type: decision
created: 2026-12-19
updated: 2026-12-20
verified: 2026-12-20
sources:
  - package.json
  - scripts/build.mjs
  - test/extension/run.cjs
  - .github/workflows/extension-build-and-test.yml
  - .github/workflows/knowledge.yml
  - .github/workflows/release.yml
  - .github/actions/verify-extension/action.yml
  - scripts/release-version.mjs
  - scripts/publish-release.sh
---
# Development and verification

Use strict TypeScript for checking and esbuild for both bundles. A single watch script handles incremental builds. F5 builds before launching the Extension Development Host. Keep Vite confined to Vitest unless the UI requires a separate development server.

Use ESLint and Prettier for consistent checks. Colocate Vitest unit tests with features. Test the packaged VSIX with VS Code Extension Test to catch missing files and runtime compatibility problems. Use temporary databases, mock future provider integrations and leave live provider tests manual. Revisit Playwright when conversations require interaction tests.

GitHub Actions runs on pull requests and pushes to main. The extension workflow checks types, lint, formatting, unit tests, packaging and installed behavior. The knowledge workflow validates the vault independently.

The manual release workflow shares the extension checks with CI. It prepares the selected branch’s version before packaging and tests the same VSIX it uploads. The default branch publishes stable releases. Other branches publish numbered GitHub beta releases. The workflow pushes the version commit and tag atomically before creating the release. A publication failure can leave the commit and tag in place.

See the [development commands](../../README.md) and [performance measurements](../performance.md).
