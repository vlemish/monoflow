# Repository guidance

Use [the code knowledge skill](.agents/skills/code-knowledge/SKILL.md) as the single ruleset for researching and maintaining the code knowledge vault in `docs/`. Keep `CLAUDE.md` as a pointer to that same ruleset.

Use the configured Git identity for commits. Never add Codex as an author, committer, or co-author. If Git has no identity configured, ask for the intended identity.

## Code readability

- Use explicit names that describe the role of a value or the purpose of an action. Prefer `conversation`, `taskId` and `saveDraft` over abbreviations or single-letter variables.
- Give each function one clear responsibility. Extract distinct steps and complex conditions into meaningfully named functions so the caller reads in the order the work happens.
- Separate logical steps within a function with a blank line. Keep related statements together. Apply the same structure to test setup, actions and assertions.
- Avoid nested ternary expressions, including in JSX. Use a named function with guard clauses, `if` statements or a `switch` for multi-way decisions. Reserve a simple ternary for a short, clear choice between two values.
- Separate top-level declarations with a blank line, including adjacent interfaces and type aliases. Group related types in a dedicated file when they obscure the implementation. Give an independently used type its own file when that makes it easier to find. Keep a small local type beside its only consumer.
