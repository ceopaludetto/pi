# @ceo.paludetto/pi-starship

## 0.6.0

## 0.5.0

## 0.4.1

## 0.4.0

### Minor Changes

- [#25](https://github.com/ceopaludetto/pi/pull/25) [`e9a0a29`](https://github.com/ceopaludetto/pi/commit/e9a0a294f1b2182a5f95930170d850a1add3b732) - Show the model as `<model> / <subscription>` using the provider's display name from pi, instead of a name formatted by pi-starship. The thinking level follows in parentheses.

## 0.3.0

### Minor Changes

- [#22](https://github.com/ceopaludetto/pi/pull/22) [`482430e`](https://github.com/ceopaludetto/pi/commit/482430e9e5818a8b9bbd5afeb744541ef8d9317c) - Add the `horizontalPadding` setting, default `0`, so the footer lines up with the prompt (it had one space on each side before). Add the `working` module, a spinner shown while the agent runs, which hides pi's own working row when it is in the layout.

## 0.2.0

### Minor Changes

- [`a58caec`](https://github.com/ceopaludetto/pi/commit/a58caec8c197db42545c1b14c046bec6c86c6396) - Require Pi 1.0.1 or newer and update development dependencies to Pi 1.0.1.

- [`0c2622d`](https://github.com/ceopaludetto/pi/commit/0c2622d1383adf8adab82a9c958b821958f1f526) - Read the footer layout from `~/.pi/agent/settings/@ceo.paludetto/pi-starship/settings.json` and add `status:<key>` modules that show the status other extensions publish with `ctx.ui.setStatus()`. The tokens module also shows the context usage as `<percent>%/<context window>` and the cache hit rate of the latest response as `⚡︎<percent>%`, with the lightning sign in its monochrome text presentation. `formatTokenCount` formats millions as `1.0M`. Remove the MCP module and the plan mode module, and drop the optional `pi-mcp-adapter` peer dependency.

### Patch Changes

- [#18](https://github.com/ceopaludetto/pi/pull/18) [`737b197`](https://github.com/ceopaludetto/pi/commit/737b197b46f31aa9662b5e1263e48b632abe4498) - Use Effect instead of `better-result` and `zod` for settings validation and error handling. The extensions bundle `effect` and `@ceo.paludetto/pi-settings` with tree-shaking, so they no longer have runtime dependencies and load faster. The settings files keep the same format.

## 0.1.0

### Patch Changes

- [#11](https://github.com/ceopaludetto/pi/pull/11) [`2463094`](https://github.com/ceopaludetto/pi/commit/2463094876b1cdb971fa4090d8f092faa33c1f3a) - Add Pi Package Gallery discoverability metadata.

- [#11](https://github.com/ceopaludetto/pi/pull/11) [`0651b4b`](https://github.com/ceopaludetto/pi/commit/0651b4b887cc1b3378142b4ed64e90420fc5ee3a) - Reorganize internal source layout: errors now live in `configuration/errors.ts` with a barrel `configuration/index.ts`, path helpers move to `utilities/paths.ts` with a `utilities/index.ts` barrel, and the settings accessor lives directly in `src/index.ts`. Missing-file reads now recover through `better-result` instead of a native `try/catch`. The public API is unchanged.

- [#11](https://github.com/ceopaludetto/pi/pull/11) [`0651b4b`](https://github.com/ceopaludetto/pi/commit/0651b4b887cc1b3378142b4ed64e90420fc5ee3a) - Upgrade `better-result` to 3.0.1 and migrate `TaggedError` declarations to the v3 class-heritage syntax.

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

- [`bb319d0`](https://github.com/ceopaludetto/pi/commit/bb319d0567ad381b434c6b78a72404ee8b96db59) - Add initial functionality

- [`bb319d0`](https://github.com/ceopaludetto/pi/commit/bb319d0567ad381b434c6b78a72404ee8b96db59) - Add more modules to starship
