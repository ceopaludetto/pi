# @ceo.paludetto/pi-rex

Tools for pi to work in [Rex](https://www.superlogical.com/rex), the terminal pi runs in. pi can open tabs and panes the
user can see, start another agent in one, wait for it, and read, type into, rename, focus or close any pane in the
session. It can also watch a pane in the background and report it when its agent stops.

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

| Action           | What it does                                                                                                                                                                                                                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `open`           | Start a shell or a `command` in a new `tab`, a pane `right` or `below` pi's own pane, or a `float`ing pane. Background by default; `focus: true` shows it. With `placement: "tab"`, `tab` names the new tab. With `right` or `below`, `anchor` (a label, block id or id ending) splits that pane instead of pi's own, in the tab it is in. |
| `read`           | The last `lines` of a pane's screen (default 200).                                                                                                                                                                                                                                                                                         |
| `send`           | Type `text` and press `keys` (`enter`, `ctrl+c`, `escape`, ...). With `wait: true`, return once the agent in the pane has started and finished the turn, with its screen.                                                                                                                                                                  |
| `wait`           | Block until the program exits (default), it listens on a TCP `port` (a number or `"any"`), its screen matches `pattern` (`regex: true` for a regular expression), or the agent reaches one of `states`. `timeout` is in seconds, default 600, at most 14400.                                                                               |
| `status`         | The agent's reported state and message, the foreground program, the exit code.                                                                                                                                                                                                                                                             |
| `list`           | Every pane in the session, with its agent state.                                                                                                                                                                                                                                                                                           |
| `rename`         | Set a pane's `label`, the name of the tab that holds it (`tab`), or both. One of them is required.                                                                                                                                                                                                                                         |
| `focus`, `close` | As named.                                                                                                                                                                                                                                                                                                                                  |
| `watch`          | Return at once and report the pane's agent later, as a `rex-watch` message with its last `lines`. See below.                                                                                                                                                                                                                               |

A `block` target is a label, a full block id, or an id ending (as `rex` itself accepts). `send`, `rename` and `close`
reach every pane but pi's own.

Agent waits read the state a program reports to Rex with OSC 7501: `idle`, `working`, `done`, `blocked` or `error`. pi
reports it on its own. `send` with `wait` fails with a stall, not success, when no new state is reported within 10
seconds of the input: the text was typed, but may not have started a turn.

`tab` is only for `placement: "tab"` and `anchor` only for `right` or `below`; anything else is rejected. If the tab cannot be
named after the terminal opened, the call fails but the terminal stays tracked, so rename the tab with `rename` and
`tab`. Panes that already exist cannot be moved yet; `rex move` in the CLI does that.

A pane opened from a pi with `PI_CODING_AGENT_DIR` set gets the same value, so an agent started there uses the same pi
configuration.

```text
{ "action": "open", "placement": "right", "label": "reviewer", "command": "pi 'Read and carry out /tmp/brief.md'" }
{ "action": "wait", "block": "reviewer", "states": ["done", "blocked", "error"] }
{ "action": "send", "block": "reviewer", "text": "Now fix the first finding.", "keys": ["enter"], "wait": true }
{ "action": "close", "block": "reviewer" }
```

## Watching panes and `/background`

`watch` takes `block` (a label or block id), `lines` (screen lines to report, default 18) and `timeout` (total seconds
to watch, default 3000, at most 14400), and returns at once. It waits for the agent in the pane to start working, then
to be done, blocked or errored, and sends the last screen lines as a `rex-watch` follow-up message that starts a turn.
A pane whose screen does not change across a whole round of ten minutes is reported as `stalled`; one still working
when the time is up as `still running`; one that cannot be read as `unreachable`. Call it once per pane, and do not
poll a watched pane: each result arrives as a message.

A watch runs on a fiber of the extension's runtime, not in the turn that started it, so Esc in the main thread does not
stop it. It runs the same requests as the other actions on the same service instead of calling the tool again, so its
polls do not run `tool_call` hooks and do not show up as tool calls.

While panes are watched, the footer status `rex` shows `Watching <block> <elapsed> · <block> <elapsed>`. With
[pi-starship](https://www.npmjs.com/package/@ceo.paludetto/pi-starship) it appears as the `status:rex` module.

`/background` lists the watched panes. `/background cancel <block|all>` stops watching one pane or all of them; a
cancelled watch sends no report.

## The `rex` skill

The package ships the `rex` skill, which pi loads with the extension. It tells the agent how to supervise subagents
in Rex panes: prepare their context, give each one a git worktree, launch them in tabs, watch them with the `watch`
action, then review, merge and close. It leaves personal conventions, such as how to name tabs or which model to pick
for each kind of task, to the user's own skills or AGENTS.md.

## Credits

The `rex` tool comes from [`@gwynnnplaine/pi-rex`](https://github.com/gwynnnplaine/pi-rex), copyright (c) 2026 Vladyslav
Hrabovyi, MIT. The request parsing, command arguments, output decoding, wait logic and the lazy loading of the Effect
program were ported from that project. The license of this package carries both notices.
