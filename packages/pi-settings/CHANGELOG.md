# @ceo.paludetto/pi-settings

## 0.6.0

## 0.5.0

## 0.4.1

## 0.4.0

## 0.3.0

## 0.2.0

### Minor Changes

- [#18](https://github.com/ceopaludetto/pi/pull/18) [`737b197`](https://github.com/ceopaludetto/pi/commit/737b197b46f31aa9662b5e1263e48b632abe4498) - Replace `better-result` and Standard Schema with Effect. `defineSettings` and `loadSettings` take an Effect `Schema`, `load`, `save`, `loadOr` and `path` are `Effect`s instead of promises of a `Result`, `resolveSettingsPath` and `normalizePluginName` return an `Effect`, and the errors are `Schema.TaggedError` classes. `SettingsValidationError` carries `issues` with a `message` and a `path` of strings, and the schema is decoded with `errors: "all"` so every failing field is reported. `effect` is now a dependency, `@standard-schema/spec` is gone.

## 0.1.0

### Minor Changes

- [#11](https://github.com/ceopaludetto/pi/pull/11) [`0651b4b`](https://github.com/ceopaludetto/pi/commit/0651b4b887cc1b3378142b4ed64e90420fc5ee3a) - Add `@ceo.paludetto/pi-settings`, a standard-schema backed settings loader for pi plugins. Plugin identifiers map to `~/.pi/agent/settings/<plugin>/settings.json` and every failure is returned as a typed `better-result` `Result`.

### Patch Changes

- [#11](https://github.com/ceopaludetto/pi/pull/11) [`0651b4b`](https://github.com/ceopaludetto/pi/commit/0651b4b887cc1b3378142b4ed64e90420fc5ee3a) - Reorganize internal source layout: errors now live in `configuration/errors.ts` with a barrel `configuration/index.ts`, path helpers move to `utilities/paths.ts` with a `utilities/index.ts` barrel, and the settings accessor lives directly in `src/index.ts`. Missing-file reads now recover through `better-result` instead of a native `try/catch`. The public API is unchanged.

- [#11](https://github.com/ceopaludetto/pi/pull/11) [`0651b4b`](https://github.com/ceopaludetto/pi/commit/0651b4b887cc1b3378142b4ed64e90420fc5ee3a) - Upgrade `better-result` to 3.0.1 and migrate `TaggedError` declarations to the v3 class-heritage syntax.
