# @ceo.paludetto/pi-rex

Tools for pi to work in [Rex](https://www.superlogical.com/rex), the terminal pi runs in. pi can open tabs and panes the
user can see, start another agent in one, wait for it, and read, type into, rename, focus or close any pane in the
session. It can also watch a pane in the background and report it when its agent stops or its command ends, and sleep
without holding the turn.

The package is a port of the `rex` tool of [`@gwynnnplaine/pi-rex`](https://github.com/gwynnnplaine/pi-rex) by Vladyslav
Hrabovyi (MIT), with the background watch of a local `rex-watch` extension added as the `watch` action. Like the
original it is built on [Effect](https://effect.website): every action is parsed into a typed request, every failure is a
typed error with a message that says what to do next, and waits are bounded polls that pi's abort interrupts. The tool
keeps the name, parameters and behavior of the original. Remove `@gwynnnplaine/pi-rex` when you install this package,
because both register `rex`.

The extension entry loads no Effect code. pi imports the Effect program with `import()` on the first call of the tool or
of `/background`, so sessions that never use Rex do not pay for it at startup.

## Install

```sh
pi install npm:@ceo.paludetto/pi-rex
```

pi must run inside a Rex terminal (`REX_BLOCK` is set), with `rex` on `PATH` or in `REX_BIN_DIR`.

## The `rex` tool

One tool, one `action` per call.

| Action   | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `open`   | Start a shell or a `command` in a new `tab`, a pane `right` or `below` pi's own pane, or a `float`ing pane. Background by default; `focus: true` shows it. With `placement: "tab"`, `tab` names the new tab. With `right` or `below`, `anchor` (a label, block id or id ending) splits that pane instead of pi's own, in the tab it is in. With `prompt`, it waits until the agent in the pane is idle, types the prompt, presses enter and waits until the agent reports a turn; `startTimeout` (default 120) bounds the wait for idle. With `watch: true`, it then watches the pane like the `watch` action, using `lines` and `timeout`. |
| `read`   | The last `lines` of a pane's screen (default 200).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `send`   | Type `text` and press `keys` (`enter`, `ctrl+c`, `escape`, ...). With `wait: true`, return once the agent in the pane has started and finished the turn, with its screen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `wait`   | Block until the program exits (default), it listens on a TCP `port` (a number or `"any"`), its screen matches `pattern` (`regex: true` for a regular expression), or the agent reaches one of `states`. `timeout` is in seconds, default 600, at most 14400.                                                                                                                                                                                                                                                                                                                                                                                |
| `status` | The agent's reported state and message, the foreground program, the exit code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `reply`  | The last message of the pi agent in a pane, in full, read from its session instead of the screen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `list`   | Every pane in the session, with the name of its tab and its agent state.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `rename` | Set a pane's `label`, the name of the tab that holds it (`tab`), or both. One of them is required.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `focus`  | As named.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `close`  | Close a pane. With `tab: true`, close the tab that holds it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `move`   | Move a pane next to another one, in the same tab or another: `block`, `anchor`, `placement` (`right`, the default, or `below`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `watch`  | Return at once and report the pane later, as a `rex` message: the agent's last reply (its last `lines` of screen when there is none to read), or the exit code and screen of a command that ended. `block` or `blocks` (several panes, one watch each). See below.                                                                                                                                                                                                                                                                                                                                                                          |
| `sleep`  | Return at once and send a `rex` message after `timeout` seconds (required), with `text` as a note. `label` names the sleep for `/background`. See below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

A `block` target is a label, a full block id, or an id ending (as `rex` itself accepts). `send`, `reply`, `rename` and
`close` reach every pane but pi's own.

Agent waits read the state a program reports to Rex with OSC 7501: `idle`, `working`, `done`, `blocked` or `error`. pi
reports it on its own. `send` with `wait` fails with a stall, not success, when no new state is reported within 10
seconds of the input: the text was typed, but may not have started a turn.

`tab` is only for `placement: "tab"` and `anchor` only for `right` or `below`; anything else is rejected. If the tab cannot be
named after the terminal opened, the call fails but the terminal stays tracked, so rename the tab with `rename` and
`tab`.

**Starting an agent in one call.** `open` with `prompt` is for a terminal that runs an agent that reports its state, such
as pi. After the terminal opens it waits for the state `idle`, types the prompt, presses enter and waits for any newer
report (a turn started, however short). If the agent never gets idle within `startTimeout`, or reports nothing after
the prompt (10 seconds, like `send` with `wait`), the call fails with an error that says so. The terminal stays open
and tracked in both cases, so read it and carry on with `send`. `timeout` keeps meaning the total watch time, so the
wait for idle has its own `startTimeout`. `lines`, `timeout` and `watch` need each other: they are rejected without
`watch: true`.

**Reading what an agent said last.** Panes are narrow and their screens end with the agent's footer, so `read` cuts a
final `DONE` or `BLOCKED` message. `reply` returns the last assistant message of the pi agent in a pane, whole, with
the state of the pane. pi reports to Rex how to resume its session (OSC 7577), and Rex lists it as
`program_resume_records`; `reply` takes the session id from there and reads the end of that session file, so it never
guesses between sessions. Sessions are looked for in the agent directory the command names, else `PI_CODING_AGENT_DIR`,
else `~/.pi/agent` (`PI_CODING_AGENT_SESSION_DIR` and `--session-dir` are honored); no file, or several, is an
error. It fails, with a message that says what to read instead, when the pane reported no pi session (pi is not running
there, or it has no message yet, since pi reports after the first one), when the pane runs another program, and for pi's
own pane. A reply is cut to the same 50 KB `read` is, keeping its end, with a note that names the session file that has
all of it. Notes in brackets say when the agent is still working, when its latest prompt has no reply yet and the text
is the one before it, and when its last message ended in an error with no text. The Rex server and the panes must run
on this machine, since the session files are read from its disk.

**Closing a tab.** `close` with `tab: true` closes the tab that holds `block`, and every pane in it. It refuses when the
tab holds panes other than `block`, and names them, unless `force: true`, because closing the tab ends their programs.
It always refuses when the tab holds pi's own pane, since that ends the session. `force` only goes with `tab: true`.

**devenv.** In a directory where the devenv shell hook (`devenv hook`) would activate, a new shell starts `devenv shell`
at its first prompt and a `command` would never run. `open` asks `devenv hook-should-activate` in the `cwd` first. When
it would activate, `open` runs the command as `devenv shell -- <shell> -c <command>` and sets `_DEVENV_HOOK_ACTIVATED`
to the `cwd`, so the hook skips it. A plain shell is left to the hook. A missing `devenv`, a failure or a timeout
count as no.

A pane opened from a pi with `PI_CODING_AGENT_DIR` set gets the same value, so an agent started there uses the same pi
configuration.

```text
{ "action": "open", "placement": "right", "label": "reviewer", "command": "pi 'Read and carry out /tmp/brief.md'" }
{ "action": "wait", "block": "reviewer", "states": ["done", "blocked", "error"] }
{ "action": "send", "block": "reviewer", "text": "Now fix the first finding.", "keys": ["enter"], "wait": true }
{ "action": "close", "block": "reviewer" }
```

## Watching panes and `/background`

`watch` takes `block` (a label or block id) or `blocks` (several of them, one watch, report and footer entry each; give one
of the two), `lines` (screen lines to report when there is no reply to read, default 18) and `timeout` (total seconds
to watch, default 3000, at most 14400), and returns at once. It waits for the agent in the pane to start working, then
to be done, blocked or errored, and sends its last reply, as `reply` reads it, as a `rex` follow-up message that
starts a turn. When the reply cannot be read, the report holds the last screen lines instead, under a line that says
why. `lines` only sets those. A pane whose screen does not change across a whole round of ten minutes is reported as
`stalled`, and one still working when the time is up as `still running`, both with their screen lines; one that cannot be read as `unreachable`. Call it once per pane, and do not
poll a watched pane: each result arrives as a message.

A watch also ends when the program of the pane ends. A pane opened with a `command` that exits, such as
`gh pr checks <n> --watch`, `gh run watch <id> --exit-status` or a test run, is reported as `finished (exit <code>)`
with its last screen lines, and a pane that was closed as `closed`. A pane whose program reports no agent state is
never called `stalled`, because a command that prints nothing for ten minutes is not stuck. Open the command with
`watch: true` to run it and watch it in one call.

`sleep` is for waits with nothing to watch. It returns at once, and after `timeout` seconds it sends the follow-up
message `Rex sleep "<label>" is over after <time>.`, followed by `text` when it was given. A sleep without `label`
is named `sleep-1`, `sleep-2` and so on. Starting a sleep under a label that is already sleeping does nothing.

Reports use the custom message type `rex`, which pi shows as the label of the message; the model reads only the text.

A watch runs on a fiber of the extension's runtime, not in the turn that started it, so Esc in the main thread does not
stop it. It runs the same requests as the other actions on the same service instead of calling the tool again, so its
polls do not run `tool_call` hooks and do not show up as tool calls.

While panes are watched or sleeps run, the footer status `rex` shows `●(<running>/<total>)`: the watches still running and every watch started since the status was last empty, so `●(2/5)` means three of five panes have reported. With
[pi-starship](https://www.npmjs.com/package/@ceo.paludetto/pi-starship) it appears as the `status:rex` module.

`/background` opens a list of the watched panes, with their elapsed times, and of the sleeps, with the time left. Pick
one to stop it or, for a pane, to focus it; with more than one entry the list ends with `Stop all`. Without a UI,
`/background` prints the same entries. `/background cancel <name|all>` stops the watches and sleeps of that name, or
all of them. A watch or sleep that was stopped sends no report.

## The `rex` skill

The package ships the `rex` skill, which pi loads with the extension. It tells the agent how to supervise subagents
in Rex panes: prepare their context, give each one a git worktree, launch them in tabs, watch them with the `watch`
action, then review, merge and close. It leaves personal conventions, such as how to name tabs or which model to pick
for each kind of task, to the user's own skills or AGENTS.md.

## Credits

The `rex` tool comes from [`@gwynnnplaine/pi-rex`](https://github.com/gwynnnplaine/pi-rex), copyright (c) 2026 Vladyslav
Hrabovyi, MIT. The request parsing, command arguments, output decoding, wait logic and the lazy loading of the Effect
program were ported from that project. The license of this package carries both notices.
