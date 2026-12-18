# @ceo.paludetto/pi-rex

## 0.6.0

### Minor Changes

- [#31](https://github.com/ceopaludetto/pi/pull/31) [`bd07a97`](https://github.com/ceopaludetto/pi/commit/bd07a97465f3795de93e56590f84692c9c4b95ff) - The `watch` action of the `rex` tool now also ends when the program of the pane ends. A command such as `gh pr checks --watch`, `gh run watch --exit-status` or a test run, opened with `open` and `watch: true`, is reported as `finished (exit <code>)` with its last screen lines, and a closed pane as `closed`. A pane whose program reports no agent state is no longer reported as `stalled`. The new `sleep` action returns at once and sends a message after `timeout` seconds, with `text` as a note, so the agent can look at something later without `sleep` in bash. Reports now use the custom message type `rex` instead of `rex-watch`. `/background` opens a list of the watches and sleeps, where each one can be stopped or its pane focused. The tool's guidelines and the `rex` skill tell the agent to run waiting commands and sleeps through `rex` instead of bash.

## 0.5.0

## 0.4.1

### Patch Changes

- [#27](https://github.com/ceopaludetto/pi/pull/27) [`604cc89`](https://github.com/ceopaludetto/pi/commit/604cc899edb9ae28ecf1b9736657c52c4d2a8b40) - Fix `open` with a `command` in a directory where the devenv shell hook activates. The command never ran, because the hook started `devenv shell` at the first prompt. `open` now asks `devenv hook-should-activate` and, when it would activate, runs the command as `devenv shell -- <shell> -c <command>` with `_DEVENV_HOOK_ACTIVATED` set to the directory.

## 0.4.0

## 0.3.0

### Minor Changes

- [#23](https://github.com/ceopaludetto/pi/pull/23) [`4113ba1`](https://github.com/ceopaludetto/pi/commit/4113ba1ac2b4267dff6aea6696be4d47fcb4ddf6) - Shorten the `rex` footer status to `●(<running>/<total>)`, the watches still running and the watches started since the status was last empty. `/background` still lists each watched pane with its elapsed time.

## 0.2.0

### Minor Changes

- [#20](https://github.com/ceopaludetto/pi/pull/20) [`fb7abb4`](https://github.com/ceopaludetto/pi/commit/fb7abb417f40081bd4de1ffc8be6ff54ec72a6b8) - Add the `reply` action to the `rex` tool, which returns the last assistant message of the pi agent in a pane, in full, instead of its cut screen with the agent's footer. It reads the session the pane's pi reported to Rex (`program_resume_records`), finds its file in the agent directory (or the one the resume command names), and reads the message from the end of the file, cut to the 50 KB limit of `read` with the session file named. It fails with a message that says what to do when the pane reported no pi session, the file is missing or several match, and for pi's own pane. A `watch` report now holds the agent's last reply instead of the screen when it can be read, and the screen lines under a line that says why when it cannot. `list` shows the name of each pane's tab, leaving out tabs nobody named. The `rex` skill uses `reply` for final messages.

- [`41988f2`](https://github.com/ceopaludetto/pi/commit/41988f27da17e6ee481d4717843b5015b75e7556) - Add `@ceo.paludetto/pi-rex`, a port on Effect of the `rex` tool of `@gwynnnplaine/pi-rex` with the background watch of the local rex-watch extension. The watch is the `watch` action of the `rex` tool (`block` or `blocks`, `lines` for the reported screen lines, `timeout` for the total watch time) and reports through a `rex-watch` message; the `/background` command lists and cancels watches. The footer status is published as `rex` (shown by pi-starship as `status:rex`), with no emoji. The Effect program loads on the first call, not at startup. The tool also names tabs (`tab` with `open` and `placement: "tab"`, or with `rename`), splits beside any pane (`anchor`), moves panes between tabs (`move`), closes a tab (`close` with `tab: true`, refused while it holds other panes unless `force: true`), and starts an agent in one call (`open` with `prompt`, `startTimeout` and `watch: true`). The package ships the `rex` skill.
