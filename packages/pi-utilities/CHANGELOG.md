# @ceo.paludetto/pi-utilities

## 0.6.0

## 0.5.0

## 0.4.1

## 0.4.0

### Minor Changes

- [#25](https://github.com/ceopaludetto/pi/pull/25) [`03098db`](https://github.com/ceopaludetto/pi/commit/03098db6bc83cfb8c54bee3cd50834b8a968855e) - Remove `formatProviderName`. pi-starship now takes the provider display name from pi.

## 0.3.0

## 0.2.0

### Minor Changes

- [`0c2622d`](https://github.com/ceopaludetto/pi/commit/0c2622d1383adf8adab82a9c958b821958f1f526) - Read the footer layout from `~/.pi/agent/settings/@ceo.paludetto/pi-starship/settings.json` and add `status:<key>` modules that show the status other extensions publish with `ctx.ui.setStatus()`. The tokens module also shows the context usage as `<percent>%/<context window>` and the cache hit rate of the latest response as `⚡︎<percent>%`, with the lightning sign in its monochrome text presentation. `formatTokenCount` formats millions as `1.0M`. Remove the MCP module and the plan mode module, and drop the optional `pi-mcp-adapter` peer dependency.

## 0.1.0

## 0.0.4

### Patch Changes

- [#9](https://github.com/ceopaludetto/pi/pull/9) [`807ad28`](https://github.com/ceopaludetto/pi/commit/807ad2839651367485209901c76e23d8d90401c7) - Publish utilities

## 0.0.3

### Patch Changes

- [#7](https://github.com/ceopaludetto/pi/pull/7) [`a4a8d16`](https://github.com/ceopaludetto/pi/commit/a4a8d16457bf5344d70c8b09b82b8f355e306baf) - Migrate to PNPM + Node + RSTest

## 0.0.2

### Patch Changes

- [#5](https://github.com/ceopaludetto/pi/pull/5) [`4fc6e44`](https://github.com/ceopaludetto/pi/commit/4fc6e44b946851bf709dbe480d2cb61b2baacace) - Fix starship prompt status line update

## 0.0.1

### Patch Changes

- [`bb319d0`](https://github.com/ceopaludetto/pi/commit/bb319d0567ad381b434c6b78a72404ee8b96db59) - Add more modules to starship
