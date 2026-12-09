---
"@ceo.paludetto/pi-prompt": patch
"@ceo.paludetto/pi-starship": patch
---

Use Effect instead of `better-result` and `zod` for settings validation and error handling. The extensions bundle `effect` and `@ceo.paludetto/pi-settings` with tree-shaking, so they no longer have runtime dependencies and load faster. The settings files keep the same format.
