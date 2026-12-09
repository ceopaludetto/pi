---
"@ceo.paludetto/pi-rex": minor
---

Add the `reply` action to the `rex` tool, which returns the last assistant message of the pi agent in a pane, in full, instead of its cut screen with the agent's footer. It reads the session the pane's pi reported to Rex (`program_resume_records`), finds its file in the agent directory (or the one the resume command names), and reads the message from the end of the file, cut to the 50 KB limit of `read` with the session file named. It fails with a message that says what to do when the pane reported no pi session, the file is missing or several match, and for pi's own pane. A `watch` report now holds the agent's last reply instead of the screen when it can be read, and the screen lines under a line that says why when it cannot. `list` shows the name of each pane's tab, leaving out tabs nobody named. The `rex` skill uses `reply` for final messages.
