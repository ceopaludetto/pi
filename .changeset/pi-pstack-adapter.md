---
"@ceo.paludetto/pi-pstack": minor
---

Add `@ceo.paludetto/pi-pstack`, Cursor's pstack skills for pi. The skills are upstream's files at a pinned commit, with the adapter line the upstream Claude Code tree adds. `pstack/docs/harness/pi.md` maps Cursor's subagents to Rex panes, `AskQuestion` to `ask_user_question`, and the model rule to `~/.pi/agent/rules/pstack-models.md`, with the `rex-conventions` model table as the fallback. `pnpm run sync` renders a new upstream commit, and `--check` reports generated files that drifted.
