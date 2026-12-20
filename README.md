# Monoflow

A VS Code extension for working with local coding sessions. Open Workspace in the Monoflow sidebar and choose New task. Pick an open folder, Claude Code or Codex, and a prompt. Use + Conversation to start independent work in the same task. Each conversation keeps its own agent, history and draft.

## Development

Use Node.js 22.19 or later and desktop VS Code 1.105 or later. Run `npm ci` and press F5 to build and launch an Extension Development Host. Open Monoflow in the Activity Bar, then run **Monoflow: Open Panel** from the Command Palette. The Workspace dashboard opens.

Run `npm run watch` for incremental rebuilds. Reload the development window for extension changes or reopen the panel for webview changes.

## Verification

- `npm run check`, `npm run lint` and `npm run format:check` validate the source.
- `npm run test:unit` runs unit and integration tests.
- `npm run package` builds the production bundles and creates `monoflow.vsix`.
- `npm run test:extension` installs that package in a temporary profile and runs the smoke test. It downloads the minimum supported VS Code by default. Set `VSCODE_EXECUTABLE_PATH` to use a local desktop executable or `VSCODE_VERSION` to test another version. Linux requires a display or `xvfb-run -a`.
- `npm test` runs the unit, packaging and extension steps together.
- `npm run knowledge` validates the [knowledge vault](docs/index.md).

See [architecture and decisions](docs/architecture.md) for the intended project structure.

## Direct sessions

Open a repository or a folder containing several repositories. The sidebar and New task list discovered Git repositories and worktrees. Run `Monoflow: Refresh Repositories` after cloning or removing a repository.

Sign in through the provider CLI. If needed, configure `monoflow.codexExecutable` or `monoflow.claudeExecutable` and reload VS Code. Leave Model and Effort on Default to use provider settings. The Effort menu lists available reasoning levels for the selected model. Permission overrides apply to the selected conversation. Claude Accept edits and Codex Workspace write follow their respective provider policies.

With an empty executable setting, Monoflow uses the installed Codex extension binary if available, then `codex` on PATH. Set `monoflow.codexExecutable` to `codex` to force PATH lookup.

References and attachments are included in prompts. Conversation content, attached text and tool output are stored locally in the extension storage directory. Use trusted folders and review what you send. Conversations sharing a folder can edit the same files concurrently.

Closing a task tab keeps its work running. After restarting VS Code, reopen the folder and select a conversation in Workspace. A message resumes its saved provider session. Interrupted turns do not restart automatically.
