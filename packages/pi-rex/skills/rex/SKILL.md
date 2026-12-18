---
name: rex
description: Run several tasks in parallel with Pi subagents in Rex panes, each in its own git worktree, while you supervise, review and merge their work. Use when the user asks to parallelize work with subagents, to supervise agents, or to work through a task list with several agents at once, and for Rex tabs and panes in general.
---

# Rex

You are the supervisor. Subagents do the work in their own worktrees and panes. You prepare their context, launch
them, watch them, review and merge what they deliver, and clean up. Fix small things yourself, such as a conflict in
a table of a document, but send real work back to the subagent that owns it, because its pane still holds the
context.

Follow the user's own conventions for worktrees, models and names when they have them, for example in another skill
or in AGENTS.md.

## 1. Prepare the context

- Give each task a clear scope: what to do, the decisions already taken, the files it may touch and how it is
  accepted. Tasks that touch the same files do not run at the same time; when some overlap is unavoidable, tell each
  subagent which files the other one owns.
- Copy every file a subagent needs from outside its worktree (another machine, a network drive, a server) into a
  local folder, and say where it is. A subagent that does not find a file will search for it, and a search over a
  mounted network drive may never end.
- Subagents get no access to servers, `sudo` or production systems. You fetch what they need.
- Write one rules file shared by all subagents and one file per task, in a temporary folder. The rules file says:
  - work only in your worktree, and leave shared planning files to the supervisor;
  - follow the project's instructions, tooling and checks;
  - update from the default branch before opening the pull request, then run the checks again;
  - open the pull request with the body in a file (`--body-file`), and never merge it;
  - stop and ask instead of making up a decision that changes the result;
  - end the last message with a fixed marker, for example `DONE` with the link and a short summary, or `BLOCKED`
    with the reason and the question.

## 2. Worktrees and caches

- Create one git worktree per task from the remote default branch, on its own branch. Unset the upstream it copies
  from the base, so the first push creates the remote branch.
- Run git and the project's tools the way the project declares (its environment wrapper, its task runner), also when
  creating worktrees: some repositories need tools on the `PATH` for checkout, such as Git LFS.
- When the user's git config disables hooks, tools that depend on them stop working silently. For example, the Git
  LFS pre-push hook never runs, so LFS objects must be pushed with `git lfs push origin <branch>`. Check the config
  and tell the subagents.
- Share build caches between worktrees when the build tool supports it safely (one cache directory locked by the
  tool), instead of copying a cache per worktree. Check free disk space before starting many tasks.

## 3. Models

List the available models with `pi --list-models`. Choose the cheapest model that can do the task well, and set the
reasoning level with `--model <name>:<level>`. Mechanical work does well on a small model; work with many open
decisions needs a large one.

## 4. Launch in tabs

Use the `rex` tool for everything about panes and tabs. Group subagents by wave or area, up to four per tab, without
taking the user's focus:

1. Open the first subagent of the group in a new tab, name the tab, start the agent with its prompt and watch it, in
   one call: `rex({action: "open", placement: "tab", tab, label, cwd, command, prompt, watch: true})`. The command
   starts the agent, for example `pi --model <name>:<level> --name "<label>"`. `prompt` waits until the agent is idle,
   types the text and presses enter, and waits until the agent is working. Make it short and point at the rules file
   and the task file. Add `--skill <directory>` to the command for skills that live outside the worktree, and set
   environment variables the task needs with `env NAME=value`.
2. Put the next subagents in the group's tab by splitting beside a pane already there, with `anchor` (its label or
   block id): `rex({action: "open", placement: "right", anchor, label, cwd, command, prompt, watch: true})`, then
   `placement: "below"` under each of the two. Without `anchor`, `right` and `below` split your own pane. Keep
   addressing the subagents by label.
3. To regroup panes that are already open, move one next to another, also from another tab:
   `rex({action: "move", block, anchor, placement: "right"})` (or `"below"`). The tool refuses to move your own
   pane.

- If `open` fails with an error that says the terminal opened but the agent did not get idle, read the pane
  (`rex({action: "read", block, lines: 30})`). A pane that waits for something else needs your answer. The pane stays open and keeps its
  label, so once the agent is idle send the prompt yourself with `rex({action: "send", block, text, keys: ["enter"]})`
  and watch it with `rex({action: "watch", block})`. For a start that is only slow, close the pane and open it again
  with a longer `startTimeout`.
- Without `prompt`, wait until the pane is idle with `rex({action: "wait", block, states: ["idle"]})` before you send.

## 5. Name tabs and panes

- Pane: the task identifier and a short title, such as `A1 Login form`.
- Tab: the project, the wave and the area.

Rename panes and tabs when their state changes (finished and waiting for review, blocked with a question, progress of
the wave), so the user can follow the work without asking. Use `rex({action: "rename", block, label})` for a pane and
`rex({action: "rename", block, tab})` for the tab that holds `block`; one call can set both.

## 6. Watch

- Watch each subagent: with `watch: true` on `open` as above, or with `rex({action: "watch", block})` for a pane that
  is already open. `rex({action: "watch", blocks: [...]})` watches several panes at once, each with its own report. The
  call returns at once, and the footer shows the watched panes, so keep working. Each result arrives later as a
  `rex` message with the agent's last reply (what `reply` returns, so a final `DONE` or `BLOCKED` message arrives
  whole), when the pane's agent is `done`, `blocked` or `error`, or `stalled` with its last screen lines when its
  screen did not change during a whole wait round. If the reply cannot be read, the message says why and holds the
  screen lines instead. Do not poll watched panes with `wait` or
  `read`. `/background` lists the watches and sleeps, and `/background cancel <block|all>` stops them.
- After answering or correcting a pane, watch it again.
- A pane that reports `done` may be waiting for an answer. Read its last message with
  `rex({action: "reply", block})` before treating it as finished; `list` shows the tab of each pane.
- A `stalled` report, the same tool call on screen for many minutes, a growing elapsed time on one command, or an
  unanswered question means the subagent is stuck. Read what it is doing with `rex({action: "read", block, lines: 30})`,
  press `escape`, give it what it was missing, and let it continue. Do not wait for the user to notice.
- A pane in the `error` state with a rate limit (HTTP 429) is not broken. Wait for the retry time it shows, then send
  `continue`. When the account has per-model limits, spread a large wave across models or providers.
- Panes are narrow and cut long messages, and their screens end with the agent's footer. Use
  `rex({action: "reply", block})` for what an agent said last, such as its `DONE` or `BLOCKED` message, and read the
  pull request description with `gh pr view <n> --json body`. Use `read` only for what is on the screen now.

## 7. Wait without holding the turn

Do not wait in bash. A `sleep`, a polling loop, `gh pr watch`, `gh pr checks --watch` or `gh run watch` in the bash
tool holds your turn until it ends, and meanwhile you cannot handle reports from subagents or answer the user.

- Run a command that waits in a pane and watch it, in one call:
  `rex({action: "open", label, cwd, command: "gh run watch <id> --exit-status", watch: true})`. The call returns at
  once. When the command ends, a `rex` message brings its exit code and last screen lines. A command that prints
  nothing for a while is not reported as stalled.
- When there is no command to watch, such as a rate limit or a deploy with no status to follow, use
  `rex({action: "sleep", timeout: <seconds>, text: "<what to do then>"})` instead of `sleep`. It returns at once,
  and a `rex` message with the text wakes you when the time is up.
- Then keep working, or end the turn. Do not poll the pane or check the sleep yourself.

## 8. Review and merge

- Read the pull request description and skim the diff. Check that it stayed within its files and met the acceptance
  criteria.
- Look for large deletions nobody asked for. A subagent that rewrites a whole file after a read that the tool cut at
  its size limit deletes the rest of the file, and the truncation notice may end up in the commit. Tell subagents to
  edit large files with targeted edits, and search the diff for the read tool's truncation notice.
- Wait for CI by watching `gh pr checks <n> --watch` in a pane, as in section 7, check that the pull request is mergeable, and merge it with a method
  the repository allows (`gh repo view --json squashMergeAllowed,mergeCommitAllowed,rebaseMergeAllowed`).
- When a pull request conflicts, send the update instruction to the subagent's pane. It knows its own changes.
- A pull request that pins a commit of another repository (a submodule, a lockfile entry) must point at the commit
  as merged. Rebase and squash merges create new commits, so merge the dependency first and update the pin before
  merging the dependent pull request.
- After a batch of merges, run the full checks on the default branch. Two pull requests that pass on their own can
  break together, for example a field added to a type in one and a test that builds that type in the other.
- When a report reveals a design problem, such as a step that fails in the real flow, send the fix back before
  merging.

## 9. Close

- Close a pane only after its pull request is merged, with `rex({action: "close", block})`. A tab closes with its last
  pane. To close a whole tab at once, use `rex({action: "close", block, tab: true})` with any pane of it: the tool
  refuses while the tab holds other panes, so check that all of them are merged and pass `force: true` only then. It
  never closes the tab that holds your own pane.
- Keep any shared task list current at the end of each wave: states, pull request numbers, decisions.
- Ask before removing worktrees or deleting branches, and list them for the user at the end.
- Report what was merged, what is blocked and why, and which decisions the user still has to make.
