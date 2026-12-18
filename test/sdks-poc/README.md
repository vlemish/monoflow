# Provider experiments

Keep provider prototypes, dependencies, test fixtures and recordings in this package.
Run commands from `test/sdks-poc` with Node.js 22+ and Git.

```sh
npm test
npm run test:pipeline -- codex
npm run test:pipeline -- claude --revise --delegate
```

The offline tests simulate replies and file writes. They never call a provider.

The guided runner creates a temporary Git repository with three project skills and a random input word.
Open the indicated directory in a second terminal using the chosen CLI with an existing subscription.
Skip the run if subscription authentication is unavailable. Send the displayed prompts in one conversation
and paste the final reply from each turn back into the runner. It checks the input and result at turn
boundaries and deletes the temporary repository on completion.

The default path takes two conversation turns and requests one read-only subagent.

1. `monoflow-pipeline` asks the child to invoke `monoflow-propose` and presents its result for review.
2. After approval the orchestrator invokes `monoflow-publish`. Its instructions contain a fresh
   four-digit stamp. The runner checks both the word and stamp in the published artifact.

The stamp demonstrates access to the publication instructions. It cannot distinguish a file read
from a native skill invocation. Check provider events for the child, its skill call and the parent's
publication call separately.

`--revise` adds a change request and a stale approval.
`--solo` runs both skills in the parent for comparison. To probe recovery, close and resume
the provider session before approving while leaving the runner open.

Review markers come from the skill. Native stage events, agent identity, delegation, and successful
reattachment require separate provider evidence. The guided runner cannot verify those properties.

Install the isolated dependencies with `npm ci`. Run `npm run check` for type checking.
Vitest's default configuration selects offline unit tests only. Live experiments require
the separate `vitest.live.ts` configuration. Keep local reports under `.test-results/`.

## Claude handoff

Follow the [Claude-only runbook](../../docs/integrations/claude_feasibility.md). Run `npm run test:claude`
for the complete Claude comparison. The command checks subscription login, sends a small echo,
then runs the remaining checks. Read the printed `comparison.md` for this run only.
Use `npm run test:claude:preflight` for discovery without prompts.

## Explicit provider checks

```sh
npm run test:preflight -- --reporter=verbose
npm run test:codex -- -t A04
npm run test:claude:basic -- -t C05
npm run test:integration
```

Preflight checks CLI connection and subscription login (A02), models (B01) and all three
fixture skills (H01). It sends no prompts. A04 sends a random echo, C04 checks the stored
reply and C05 reconnects with a fresh client to recall a marker. These consume subscription
usage. The full integration command runs both providers sequentially. Codex uses GPT-6 Luna
at medium effort. Claude uses the installed CLI. B05 tries a listed Haiku or Sonnet override. Disable any paid
overage options in your account before live runs. No API key fallback is implemented.

Inspect the printed evidence directory for the Markdown matrix, JSON summary and redacted
JSONL event sequence. Blocked scenarios appear as skipped in Vitest. Check the report even
when the process exits successfully. The basic checks use read-only tasks. Advanced probes include controlled fixture writes.

Run `npm run test:probes -- -t inspection` for Codex-only metadata checks without turns.
Select `lifecycle`, `reconnect` (Unix only) or `agents` to exercise live work. These probes
consume subscription usage. Each logs observed and unverified capabilities independently.
A successful Vitest process means the experiment completed. Read its observations for the
actual results. See [Codex findings](../../docs/integrations/codex_feasibility.md).

The `permissions` probe exercises two shell decisions. It allows only the fixture's
exact touch command in the temporary working directory. The separate `clarification`
probe checks question callbacks and asynchronous question metadata.

`npm run test:probes -- -t pipeline` uses a temporary writable workspace for a solo
skill invocation, revision, restart and publication. The separate `mcp` experiment
registers a temporary echo tool and calls it directly without sending a prompt.

The `steer` experiment targets a live child on its own turn. The `context` probe
checks a workspace file, selected code, an explicit model override and JSON output.
Use `npm run test:probes -- -t 'context|steer'` to select just those two.

Run `npm run test:report` offline to aggregate Codex attempts by check and CLI version
in `.test-results/codex.md` and `.test-results/codex.json`. The Markdown links to each
latest run, and JSON retains each attempt. Earlier harness errors stay visible.
