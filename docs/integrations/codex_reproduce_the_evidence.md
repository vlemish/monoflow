---
type: integration
created: 2026-12-18
updated: 2026-12-18
verified: 2026-12-18
sources:
  - test/sdks-poc/README.md
  - test/sdks-poc/integration/reconnect.ts
---
# Reproduce the evidence

[Provider overview](./codex_feasibility.md)

From `test/sdks-poc` with Node.js 22+ and Git, install with `npm ci`. Offline checks and type checks use `npm test` and `npm run check`. All live commands in this note require the user's authenticated Codex CLI. Prompting consumes subscription usage.

```sh
npm run test:codex -- -t 'A02|B01|H01'
npm run test:codex
npm run test:probes -- -t 'inspection|lifecycle|reconnect'
npm run test:probes -- -t 'agents|steer|permissions|clarification'
npm run test:probes -- -t 'pipeline|context|mcp'
npm run test:report
```

Read `.test-results/codex.md` and the linked per-run records. Completion of an exploratory test means it recorded observations. Inspect each outcome. The original local report contained 63 check labels, with 52 latest passes, 10 inconclusive results and the earlier proxy failure. These include retries and superseded checks. They are not a percentage of product requirements.
