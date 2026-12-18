---
name: monoflow-publish
description: Publish the approved Monoflow fixture proposal after a matching user approval.
---

Check the latest user approval against the pending REVIEW revision and word.
If missing or mismatched, return BLOCKED without writing.
Otherwise write one line to result.txt containing the approved word followed by a space and the publication stamp {{STAMP}}.
Reply only DONE followed by a space and the revision number.
