---
"@ceo.paludetto/pi-rex": minor
---

The `watch` action of the `rex` tool now also ends when the program of the pane ends. A command such as `gh pr checks --watch`, `gh run watch --exit-status` or a test run, opened with `open` and `watch: true`, is reported as `finished (exit <code>)` with its last screen lines, and a closed pane as `closed`. A pane whose program reports no agent state is no longer reported as `stalled`. The new `sleep` action returns at once and sends a message after `timeout` seconds, with `text` as a note, so the agent can look at something later without `sleep` in bash. Reports now use the custom message type `rex` instead of `rex-watch`. `/background` opens a list of the watches and sleeps, where each one can be stopped or its pane focused. The tool's guidelines and the `rex` skill tell the agent to run waiting commands and sleeps through `rex` instead of bash.
