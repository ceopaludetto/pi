---
"@ceo.paludetto/pi-settings": minor
---

Replace `better-result` and Standard Schema with Effect. `defineSettings` and `loadSettings` take an Effect `Schema`, `load`, `save`, `loadOr` and `path` are `Effect`s instead of promises of a `Result`, `resolveSettingsPath` and `normalizePluginName` return an `Effect`, and the errors are `Schema.TaggedError` classes. `SettingsValidationError` carries `issues` with a `message` and a `path` of strings, and the schema is decoded with `errors: "all"` so every failing field is reported. `effect` is now a dependency, `@standard-schema/spec` is gone.
