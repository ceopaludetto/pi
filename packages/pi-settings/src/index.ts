import type { InvalidPluginNameError, SettingsError,	SettingsIssue } from "~/configuration";

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as SchemaIssue from "effect/SchemaIssue";

import {
	SettingsIoError,
	SettingsNotFoundError,
	SettingsParseError,
	SettingsValidationError,
} from "~/configuration";
import { resolveSettingsPath } from "~/utilities";

export * from "~/configuration";
export * from "~/utilities";

/** Any Effect Schema that decodes without requiring services. */
export type SettingsSchema = Schema.Codec<unknown, unknown>;

export type InferSettings<Definition extends SettingsSchema> = Definition["Type"];

export type SettingsOptions<Definition extends SettingsSchema> = {
	/**
	 * Raw value validated when the settings file is missing.
	 *
	 * Defaults to `undefined`, which makes {@link Settings.load} fail with
	 * `SettingsNotFoundError`. Pass `{}` to let schema defaults kick in.
	 */
	defaults?: Definition["Encoded"];
};

export type Settings<Definition extends SettingsSchema> = {
	/** Plugin identifier, e.g. `@ceo.paludetto/pi-prompt`. */
	readonly plugin: string;
	/** Absolute path of the backing `settings.json`. */
	readonly path: Effect.Effect<string, InvalidPluginNameError>;
	/** Reads, parses and validates the settings file. */
	readonly load: Effect.Effect<InferSettings<Definition>, SettingsError>;
	/** Like {@link Settings.load} but falls back to `fallback` on any failure. */
	readonly loadOr: (fallback: InferSettings<Definition>) => Effect.Effect<InferSettings<Definition>>;
	/** Validates and persists settings, creating parent directories as needed. */
	readonly save: (value: Definition["Encoded"]) => Effect.Effect<InferSettings<Definition>, SettingsError>;
};

/**
 * Creates a typed settings accessor for a pi plugin.
 *
 * The plugin identifier is used as the path inside the pi configuration folder,
 * so `@ceo.paludetto/pi-prompt` maps to
 * `~/.pi/agent/settings/@ceo.paludetto/pi-prompt/settings.json`.
 *
 * The returned values are effects: nothing is read or written until you run them.
 *
 * @example
 * const schema = Schema.Struct({
 *   symbol: Schema.String.pipe(Schema.withDecodingDefault(Effect.succeed("π"))),
 * });
 * const settings = defineSettings("@ceo.paludetto/pi-prompt", schema, { defaults: {} });
 * const configuration = await Effect.runPromise(settings.loadOr({ symbol: "π" }));
 */
export function defineSettings<Definition extends SettingsSchema>(
	plugin: string,
	schema: Definition,
	options: SettingsOptions<Definition> = {},
): Settings<Definition> {
	const path = resolveSettingsPath(plugin);

	const load = Effect.gen(function* () {
		const file = yield* path;
		const content = yield* readSettingsFile(plugin, file);

		if (content === null) {
			if (options.defaults === undefined)
				return yield* new SettingsNotFoundError({ plugin, path: file });

			return yield* validate(schema, options.defaults, plugin, file);
		}

		const raw = yield* parseJson(plugin, file, content);

		return yield* validate(schema, raw, plugin, file);
	});

	const save = Effect.fnUntraced(function* (
		value: Definition["Encoded"],
	): Effect.fn.Return<InferSettings<Definition>, SettingsError> {
		const file = yield* path;
		const validated = yield* validate(schema, value, plugin, file);

		yield* writeSettingsFile(plugin, file, validated, schema);

		return validated;
	});

	return {
		plugin,
		path,
		load,
		loadOr: (fallback) => load.pipe(Effect.orElseSucceed(() => fallback)),
		save,
	};
}

/** Convenience one-shot helper around {@link defineSettings}. */
export function loadSettings<Definition extends SettingsSchema>(
	plugin: string,
	schema: Definition,
	options: SettingsOptions<Definition> = {},
): Effect.Effect<InferSettings<Definition>, SettingsError> {
	return defineSettings(plugin, schema, options).load;
}

/** Reads the file, mapping a missing file to `null` instead of a failure. */
function readSettingsFile(plugin: string, path: string): Effect.Effect<string | null, SettingsIoError> {
	return Effect.tryPromise({
		try: (): Promise<string | null> => readFile(path, "utf8"),
		catch: (cause) => new SettingsIoError({ plugin, path, operation: "read", cause }),
	}).pipe(
		Effect.catchIf(
			(error) => isNotFound(error),
			() => Effect.succeed(null),
		),
	);
}

/** Writes the encoded form of `value`, so a schema with transformations round-trips. */
function writeSettingsFile<Definition extends SettingsSchema>(
	plugin: string,
	path: string,
	value: InferSettings<Definition>,
	schema: Definition,
): Effect.Effect<void, SettingsIoError | SettingsValidationError> {
	return Effect.gen(function* () {
		const encoded = yield* Schema.encodeUnknownEffect(schema)(value).pipe(
			Effect.mapError((error) => new SettingsValidationError({ plugin, path, issues: toSettingsIssues(error) })),
		);

		yield* Effect.tryPromise({
			try: async () => {
				await mkdir(dirname(path), { recursive: true });
				await writeFile(path, `${JSON.stringify(encoded, null, 2)}\n`, "utf8");
			},
			catch: (cause) => new SettingsIoError({ plugin, path, operation: "write", cause }),
		});
	});
}

function parseJson(plugin: string, path: string, content: string): Effect.Effect<unknown, SettingsParseError> {
	return Effect.try({
		try: () => JSON.parse(content) as unknown,
		catch: (cause) => new SettingsParseError({ plugin, path, cause }),
	});
}

function validate<Definition extends SettingsSchema>(
	schema: Definition,
	// Parsed file content is untrusted until the schema decodes it.
	// ast-grep-ignore: no-unknown-parameters-typescript
	value: unknown,
	plugin: string,
	path: string,
): Effect.Effect<InferSettings<Definition>, SettingsValidationError> {
	return Schema.decodeUnknownEffect(schema)(value, { errors: "all" }).pipe(
		Effect.mapError((error) => new SettingsValidationError({ plugin, path, issues: toSettingsIssues(error) })),
	);
}

function toSettingsIssues(error: Schema.SchemaError): ReadonlyArray<SettingsIssue> {
	return SchemaIssue.makeFormatterStandardSchemaV1()(error.issue).issues.map((issue) => ({
		message: issue.message,
		path: (issue.path ?? []).map((segment) => String(Predicate.isObject(segment) ? segment.key : segment)),
	}));
}

function isNotFound(error: SettingsIoError): boolean {
	return Predicate.hasProperty(error.cause, "code") && error.cause.code === "ENOENT";
}
