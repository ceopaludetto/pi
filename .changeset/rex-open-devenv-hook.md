---
"@ceo.paludetto/pi-rex": patch
---

Fix `open` with a `command` in a directory where the devenv shell hook activates. The command never ran, because the hook started `devenv shell` at the first prompt. `open` now asks `devenv hook-should-activate` and, when it would activate, runs the command as `devenv shell -- <shell> -c <command>` with `_DEVENV_HOOK_ACTIVATED` set to the directory.
