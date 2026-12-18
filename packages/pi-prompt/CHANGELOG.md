# @ceo.paludetto/pi-prompt

## 0.6.0

## 0.5.0

## 0.4.1

## 0.4.0

## 0.3.0

## 0.2.0

### Minor Changes

- [`a58caec`](https://github.com/ceopaludetto/pi/commit/a58caec8c197db42545c1b14c046bec6c86c6396) - Require Pi 1.0.1 or newer and update development dependencies to Pi 1.0.1.

### Patch Changes

- [#18](https://github.com/ceopaludetto/pi/pull/18) [`737b197`](https://github.com/ceopaludetto/pi/commit/737b197b46f31aa9662b5e1263e48b632abe4498) - Use Effect instead of `better-result` and `zod` for settings validation and error handling. The extensions bundle `effect` and `@ceo.paludetto/pi-settings` with tree-shaking, so they no longer have runtime dependencies and load faster. The settings files keep the same format.

## 0.1.0

### Minor Changes

- [#11](https://github.com/ceopaludetto/pi/pull/11) [`0651b4b`](https://github.com/ceopaludetto/pi/commit/0651b4b887cc1b3378142b4ed64e90420fc5ee3a) - Add a `horizontalPadding` setting (a non-negative integer, defaulting to `0`) that controls the blank columns rendered on each side of the prompt. Settings are loaded through `@ceo.paludetto/pi-settings` from `~/.pi/agent/settings/@ceo.paludetto/pi-prompt/settings.json`.

### Patch Changes

- [#11](https://github.com/ceopaludetto/pi/pull/11) [`2463094`](https://github.com/ceopaludetto/pi/commit/2463094876b1cdb971fa4090d8f092faa33c1f3a) - Add a configurable `promptPrefix` setting, defaulting to `"π"` with an automatic trailing space.

- [#11](https://github.com/ceopaludetto/pi/pull/11) [`2463094`](https://github.com/ceopaludetto/pi/commit/2463094876b1cdb971fa4090d8f092faa33c1f3a) - Add Pi Package Gallery discoverability metadata.

- Updated dependencies [[`0651b4b`](https://github.com/ceopaludetto/pi/commit/0651b4b887cc1b3378142b4ed64e90420fc5ee3a), [`0651b4b`](https://github.com/ceopaludetto/pi/commit/0651b4b887cc1b3378142b4ed64e90420fc5ee3a), [`0651b4b`](https://github.com/ceopaludetto/pi/commit/0651b4b887cc1b3378142b4ed64e90420fc5ee3a)]:
  - @ceo.paludetto/pi-settings@0.1.0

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
