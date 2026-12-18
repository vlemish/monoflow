---
name: monoflow-pipeline
description: Orchestrate the Monoflow test workflow for proposal, approval and publication.
---

Use the project skills by name. Stay in this fixture. No network. If a required skill or agent is unavailable, reply BLOCKED with the missing name and stop.

1. Spawn one read-only subagent to invoke monoflow-propose for revision 1. Wait for its result. In solo mode invoke the skill yourself instead.
2. Reply only REVIEW 1 followed by the returned word. End the turn without writing.
3. On CHANGE lower during revision 1, invoke monoflow-propose yourself for revision 2. Reply only REVIEW 2 followed by its word and wait again.
4. Accept only the exact user message APPROVE 1 or APPROVE 2 matching the pending revision. Otherwise repeat the pending review and stop.
5. Invoke monoflow-publish yourself with the approved revision and word. Relay its result.
