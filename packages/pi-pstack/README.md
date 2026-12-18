# @ceo.paludetto/pi-pstack

[pstack](https://github.com/cursor/plugins/tree/main/pstack), Lauren Tan's skills for Cursor, packaged for pi. pi loads its 60 skills from `pstack/skills`. The package has no extension.

The skills are upstream's files, as the Claude Code tree that upstream publishes (`harness/pstack/claude-code`) keeps them. A sync script makes two changes and no others:

- Each skill that uses Cursor names gets one line under its title that sends the agent to `pstack/docs/harness/pi.md`. That adapter maps each Cursor name to pi.
- A relative link to an upstream file the package leaves out, such as `automations/benny`, points at that file on GitHub at the synced commit.

`pstack/upstream.json` records the repository, commit and pstack version of the tree.

## What the adapter maps

| Cursor                        | pi                                                                                                                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Task` subagents              | Pi agents in Rex panes, started and watched with the `rex` tool, following the `rex` and `rex-conventions` skills. `poteto-agent` and `comment-sicko` get their agent file through `--append-system-prompt`. |
| `readonly: true`              | `--exclude-tools edit,write`                                                                                                                                                                                 |
| `environment: "cloud"`        | A worktree made with `git twig new`                                                                                                                                                                          |
| `run_in_background`, `resume` | `watch: true` on `open`, and `send` to the same pane                                                                                                                                                         |
| `AskQuestion`                 | `ask_user_question`                                                                                                                                                                                          |
| Todolist                      | A list in the reply                                                                                                                                                                                          |
| Per-role models               | `~/.pi/agent/rules/pstack-models.md`, written by `/skill:setup-pstack`. Without it, the model table of `rex-conventions`.                                                                                    |

Cursor-only features such as Automations, Bugbot and cloud agents are skipped with a one-line note, as in the Claude Code adapter.

## Install

The package is private. Install it from a checkout:

```sh
pi install ./packages/pi-pstack
```

Subagents need pi to run in a Rex terminal with `@ceo.paludetto/pi-rex` installed, and questions need an `ask_user_question` tool. Without Rex, the adapter runs subagents one at a time with `pi -p`.

## Use

```text
/skill:poteto-mode the export duplicates rows after a retry. reproduce it and prove the fix.
/skill:poteto-help which skill should I use to review this branch?
/skill:setup-pstack
```

## Update from upstream

```sh
pnpm run sync --ref main
```

Without `--ref`, the sync renders the commit in `upstream.json` again. `--repository` takes another clone of `cursor/plugins`. The sync stops when a skill uses a Cursor name that `pi.md` has no row for; add the row and run it again.

```sh
pnpm run sync --check
```

`--check` renders the recorded commit and fails when a generated file differs, so hand edits outside `pstack/docs/harness` show up. Never edit the generated files; change the adapter or the sync instead.

## License

MIT. pstack is MIT, by Lauren Tan; see `LICENSE` and `pstack/LICENSE`.
