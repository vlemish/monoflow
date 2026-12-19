# Monoflow

A VS Code extension for working with local coding sessions. This foundation provides an empty Tasks sidebar and a panel that verifies communication with the extension host.

## Development

Use Node.js 22.19 or later and desktop VS Code 1.105 or later. Run `npm ci` and press F5 to build and launch an Extension Development Host. Open Monoflow in the Activity Bar, then run **Monoflow: Open Panel** from the Command Palette. The panel should report a connection.

Run `npm run watch` for incremental rebuilds. Reload the development window for extension changes or reopen the panel for webview changes.

## Verification

- `npm run check`, `npm run lint` and `npm run format:check` validate the source.
- `npm run test:unit` runs the protocol tests.
- `npm run package` builds the production bundles and creates `monoflow.vsix`.
- `npm run test:extension` installs that package in a temporary profile and runs the smoke test. It downloads the minimum supported VS Code by default. Set `VSCODE_EXECUTABLE_PATH` to use a local desktop executable or `VSCODE_VERSION` to test another version. Linux requires a display or `xvfb-run -a`.
- `npm test` runs the unit, packaging and extension steps together.
- `npm run knowledge` validates the [knowledge vault](docs/index.md).

See [architecture and decisions](docs/architecture.md) for the intended project structure.
