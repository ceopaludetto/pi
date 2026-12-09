---
"@ceo.paludetto/pi-starship": minor
---

Read the footer layout from `~/.pi/agent/settings/@ceo.paludetto/pi-starship/settings.json` and add `status:<key>` modules that show the status other extensions publish with `ctx.ui.setStatus()`. Remove the MCP module and the plan mode module, and drop the optional `pi-mcp-adapter` peer dependency.
