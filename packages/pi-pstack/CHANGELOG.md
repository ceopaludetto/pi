# @ceo.paludetto/pi-pstack

## 0.6.0

## 0.5.0

### Minor Changes

- [#29](https://github.com/ceopaludetto/pi/pull/29) [`5d2cff5`](https://github.com/ceopaludetto/pi/commit/5d2cff5161e3d6afe8070cf1d717f5b53593a1a7) - Add `@ceo.paludetto/pi-pstack`, Cursor's pstack skills for pi. The skills are upstream's files at a pinned commit, with the adapter line the upstream Claude Code tree adds. `pstack/docs/harness/pi.md` maps Cursor's subagents to Rex panes, `AskQuestion` to `ask_user_question`, and the model rule to `~/.pi/agent/rules/pstack-models.md`, with the `rex-conventions` model table as the fallback. `pnpm run sync` renders a new upstream commit, and `--check` reports generated files that drifted.
