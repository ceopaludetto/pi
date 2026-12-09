# @ceo.paludetto/pi-settings

Standardized, type-safe settings for pi plugins and skills.

A plugin identifier doubles as its configuration path, so `@ceo.paludetto/pi-prompt` resolves to:

```
~/.pi/agent/settings/@ceo.paludetto/pi-prompt/settings.json
```

Validation uses an [Effect](https://effect.website) `Schema`. Every operation is an `Effect` that fails with a typed
error; nothing throws.

## Usage

```ts
import { defineSettings } from "@ceo.paludetto/pi-settings";
import { Effect, Schema } from "effect";

const schema = Schema.Struct({
	symbol: Schema.String.pipe(Schema.withDecodingDefault(Effect.succeed("π"))),
	color: Schema.optionalKey(Schema.String),
});

const settings = defineSettings("@ceo.paludetto/pi-prompt", schema, { defaults: {} });

// Effect<{ readonly symbol: string; readonly color?: string }, SettingsError>
const program = settings.load.pipe(
	Effect.tap((configuration) => Effect.log(configuration.symbol)),
	Effect.catch((error) => Effect.logError(error.message)),
);

// Or ignore failures with a fallback
const configuration = await Effect.runPromise(settings.loadOr({ symbol: "π" }));

// Validate and persist (creates parent directories)
await Effect.runPromise(settings.save({ symbol: ">" }));
```

One-shot helper:

```ts
import { loadSettings } from "@ceo.paludetto/pi-settings";

const effect = loadSettings("@ceo.paludetto/pi-prompt", schema);
```

The schema must decode without requiring any Effect services. `save` takes the encoded form of the schema and writes
the encoded value of the validated result.

## Behaviour

| Situation                    | Result                                                   |
| ---------------------------- | -------------------------------------------------------- |
| File missing, no `defaults`  | fails with `SettingsNotFoundError`                       |
| File missing, `defaults` set | `defaults` validated through the schema                  |
| Invalid JSON                 | fails with `SettingsParseError`                          |
| Schema mismatch              | fails with `SettingsValidationError` listing every issue |
| Unreadable / unwritable file | fails with `SettingsIoError`                             |
| Unsafe identifier (`../etc`) | fails with `InvalidPluginNameError`                      |

Errors are `Schema.TaggedError`s, so they can be recovered by tag:

```ts
settings.load.pipe(
	Effect.catchTags({
		SettingsNotFoundError: (error) => Effect.succeed(`create ${error.path}`),
		SettingsValidationError: (error) => Effect.succeed(error.issues.map((issue) => issue.message).join(", ")),
		SettingsParseError: (error) => Effect.succeed(error.message),
		SettingsIoError: (error) => Effect.succeed(error.message),
		InvalidPluginNameError: (error) => Effect.succeed(error.message),
	}),
);
```

## Paths

| Export                       | Description                                            |
| ---------------------------- | ------------------------------------------------------ |
| `resolveAgentDirectory()`    | `~/.pi/agent` (or `$PI_AGENT_DIR`, `$PI_HOME`)         |
| `resolveSettingsDirectory()` | `~/.pi/agent/settings`                                 |
| `resolveSettingsPath(name)`  | Effect with the full `settings.json` path for a plugin |
