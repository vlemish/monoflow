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
