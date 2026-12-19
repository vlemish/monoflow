---
type: decision
created: 2026-12-19
updated: 2026-12-19
verified: 2026-12-19
sources:
  - test/extension/run.cjs
  - test/extension/suite.cjs
  - scripts/build.mjs
---
# Extension performance baseline

Use advisory targets until repeated runs establish variance. On 2026-12-19 a clean source copy on Linux x64 ran npm ci, npm run build, npm run package and npm run test:extension. VS Code 1.105.0 used Node 22.19.0 with a temporary profile and empty workspace.

| Measurement | Single observation | Target |
| --- | ---: | ---: |
| Explicit activation | 44.2 ms | under 100 ms |
| Show Tasks until visible | 124.4 ms | none |
| Open panel through handshake | 172.5 ms | under 300 ms |
| Dispose then open again, opening time only | 112.0 ms | none |
| Packaged VSIX | 21,605 bytes | under 5 MB |

The handshake measures messaging readiness. It does not measure first paint. Visibility polling uses a 50 ms interval. Reproduce with npm test on a desktop or under Xvfb. Compare the same runtime, workload and machine.

Future targets include conversation switching under 200 ms, streaming at 20–30 updates per second, idle CPU under 1% and idle host memory overhead under 50 MB. Measure webview memory separately and exclude provider processes. These metrics remain unmeasured. Introduce simulated workloads with the relevant features. Avoid startup scans, polling in production and unbounded caches. Page long histories and batch UI updates.

See [architecture](architecture.md).
