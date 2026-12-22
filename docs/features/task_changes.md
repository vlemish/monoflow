---
type: feature
created: 2026-12-21
updated: 2026-12-21
verified: 2026-12-21
sources:
  - src/extension.ts
  - src/presentation/workspaceTree.ts
  - src/presentation/changesTree.ts
  - src/presentation/taskDiff.ts
  - src/adapters/gitInspection.ts
  - src/adapters/gitAttribution.ts
  - src/adapters/gitBaseline.ts
  - src/adapters/gitFiles.ts
  - src/domain/session.ts
  - src/features/runGuard.ts
  - src/features/taskGit.ts
  - src/adapters/gitInspection.test.ts
  - src/domain/gitChanges.ts
---
# Inspect task changes

Expand a Git task under **Repositories**, then expand **Changes**. The description shows the task branch and comparison base. Use **Refresh Repositories** in the Tasks toolbar after editing, committing, pushing or integrating. Select a file to open a native VS Code diff with read-only snapshots.

- **Uncommitted** compares the branch tip with the index for staged edits and the index with disk for unstaged edits. A file can appear twice. Untracked files start empty.
- **Outgoing commits** uses the locally known upstream. Expand a commit to compare it with its first parent. The root commit starts empty. Without an upstream, use **All task changes**.
- **All task changes** compares the merge base with the saved branch tip or the matching worktree on disk, including untracked files. Pushing preserves this comparison. Merging the branch into the base moves the merge base forward.

With no matching worktree, only committed changes are available. The view includes all edits in a shared worktree. It does not attribute files to individual conversations. See [Task management](task_management.md) for branch and worktree selection.

## File attribution

Monoflow saves the branch tip and fingerprints of local files when you create the task, including inspection-only tasks. Changing the repository, branch or worktree starts a new baseline. Changing only the comparison base keeps the original evidence. The catalog stores file paths and fingerprints without saving file contents.

- **Pre-existing** indicates a change already present at association.
- **During task** indicates a change since association. Manual edits and work by other tools can appear here.
- **Mixed** means a previously changed file has additional edits. Attribution applies to files, not individual lines.
- **Uncertain** means different tasks ran concurrently in the same worktree in this extension window. The warning persists for subsequent changes until reassociation.
- **Unknown** means evidence is missing or unreliable, for example on older tasks or after a history rewrite.

Hover over a file for details. These labels never filter the comparison or change the diff endpoints.
