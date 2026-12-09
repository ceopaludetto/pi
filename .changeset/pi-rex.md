---
"@ceo.paludetto/pi-rex": minor
---

Add `@ceo.paludetto/pi-rex`, a port on Effect of the `rex` tool of `@gwynnnplaine/pi-rex` with the background watch of the local rex-watch extension. The watch is the `watch` action of the `rex` tool (`block` or `blocks`, `lines` for the reported screen lines, `timeout` for the total watch time) and reports through a `rex-watch` message; the `/background` command lists and cancels watches. The footer status is published as `rex` (shown by pi-starship as `status:rex`), with no emoji. The Effect program loads on the first call, not at startup. The tool also names tabs (`tab` with `open` and `placement: "tab"`, or with `rename`), splits beside any pane (`anchor`), moves panes between tabs (`move`), closes a tab (`close` with `tab: true`, refused while it holds other panes unless `force: true`), and starts an agent in one call (`open` with `prompt`, `startTimeout` and `watch: true`). The package ships the `rex` skill.
