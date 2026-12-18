---
name: code-knowledge
description: Research, document, and maintain this repository's code knowledge vault in docs/.
---

# Code knowledge

Use this skill when investigating repository behavior or creating, updating, or reviewing code knowledge pages in `docs/`. The vault is an Obsidian-compatible set of ordinary Markdown files; keep links portable as relative Markdown links.

## Retrieval and investigation

- Start with `docs/index.md`. Spend no more than 5,000 tokens on initial retrieval: read the index and only the linked notes needed for the current question. Search the repository when the index does not answer it.
- Treat investigations as read-only. Do not alter application code, data, configuration, or runtime behavior while researching. A separate explicit implementation request may authorize code changes.
- Ground claims in inspected repository files. Preserve evidence distinctions: label direct observations, inference, and unverified behavior clearly; retain caveats and reproduction details when migrating prior findings.
- Record repository-relative paths in `sources`. Link related pages with relative Markdown links. Use `symbols` and `aliases` only when helpful.
- When implementing code, check notes that cite the changed sources and update affected behavior notes in the same change. Avoid date-only churn unless the evidence was actually rechecked. Link each new page from `docs/index.md` or a related page.
- Check changed pages with `npm run knowledge` before finishing. The validator checks hard token budgets using `js-tiktoken` with `cl100k_base`; count the full page including YAML metadata. Do not exceed the budget assigned by the page type below.
- Ignore `docs/.obsidian/` and `docs/.trash/` as vault-local state.

## Page conventions

Use `snake_case.md` filenames and a readable title as the first H1. Every page must have YAML fields `type`, `created`, `updated`, `verified`, and `sources` (a YAML list of repository-relative paths). Dates use `YYYY-MM-DD`. Set `created` once, update `updated` on edits, and set `verified` to a required `YYYY-MM-DD` date only after checking its evidence; do not use `null` or change dates without re-verification. Keep each note focused and split long notes by feature or concern.

Allowed types and maximum token counts, including YAML metadata:

| Type | Maximum |
| --- | ---: |
| `index` | 500 |
| `concept` | 500 |
| `component` | 800 |
| `flow` | 800 |
| `feature` | 1000 |
| `integration` | 1000 |
| `architecture` | 1500 |
| `decision` | 600 |

Use `docs/index.md` as the vault entry point. It should link to the major feature and component notes and help readers discover relevant evidence. Keep the index concise.

## Page starter

Start a page with shared YAML metadata and choose focused headings for its type. Replace placeholders with inspected facts. Sources must be repository-relative paths, verified is the date evidence was checked, and links are relative Markdown links.

```markdown
---
type: feature
created: YYYY-MM-DD
updated: YYYY-MM-DD
verified: YYYY-MM-DD
sources:
  - path/to/source
symbols: []
aliases: []
---

# Readable Title

## Purpose
## Behavior and evidence
## Related
- [Related note](relative_note.md)
```

| Type | Useful headings |
| --- | --- |
| `feature` | Purpose · behavior and evidence · related |
| `component` | Responsibility · interfaces and behavior · related |
| `flow` | Trigger and participants · steps and evidence · related |
