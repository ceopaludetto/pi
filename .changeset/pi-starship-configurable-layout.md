---
"@ceo.paludetto/pi-starship": minor
"@ceo.paludetto/pi-utilities": minor
---

Read the footer layout from `~/.pi/agent/settings/@ceo.paludetto/pi-starship/settings.json` and add `status:<key>` modules that show the status other extensions publish with `ctx.ui.setStatus()`. The tokens module also shows the context usage as `<percent>%/<context window>` and the cache hit rate of the latest response as `⚡︎<percent>%`, with the lightning sign in its monochrome text presentation. `formatTokenCount` formats millions as `1.0M`. Remove the MCP module and the plan mode module, and drop the optional `pi-mcp-adapter` peer dependency.
