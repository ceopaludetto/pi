import { defineSettings } from "@ceo.paludetto/pi-settings";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

export const PLUGIN_NAME = "@ceo.paludetto/pi-starship";

export const STATUS_MODULE_PREFIX = "status:";

const builtinModuleNameSchema = Schema.Literals(["starship", "model", "tokens", "working"]);

const statusModuleNameSchema = Schema.TemplateLiteral([STATUS_MODULE_PREFIX, Schema.String]).check(
	Schema.makeFilter((name) => name.length > STATUS_MODULE_PREFIX.length || "A status module needs a status key"),
);

export const moduleNameSchema = Schema.Union([builtinModuleNameSchema, statusModuleNameSchema]);

export type BuiltinModuleName = typeof builtinModuleNameSchema.Type;
export type StatusModuleName = typeof statusModuleNameSchema.Type;
export type ModuleName = typeof moduleNameSchema.Type;

export const DEFAULT_STARSHIP_SETTINGS = {
	horizontalPadding: 0,
	left: ["starship"],
	right: ["model", "tokens"],
} as const satisfies { horizontalPadding: number; left: ReadonlyArray<ModuleName>; right: ReadonlyArray<ModuleName> };

const moduleListSchema = Schema.Array(moduleNameSchema);

export const starshipSettingsSchema = Schema.Struct({
	horizontalPadding: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(
		Schema.withDecodingDefault(Effect.succeed(DEFAULT_STARSHIP_SETTINGS.horizontalPadding)),
	),
	left: moduleListSchema.pipe(Schema.withDecodingDefault(Effect.succeed(DEFAULT_STARSHIP_SETTINGS.left))),
	right: moduleListSchema.pipe(Schema.withDecodingDefault(Effect.succeed(DEFAULT_STARSHIP_SETTINGS.right))),
});

export type StarshipSettings = typeof starshipSettingsSchema.Type;

/**
 * Typed accessor for the pi-starship settings file.
 *
 * Backed by `~/.pi/agent/settings/@ceo.paludetto/pi-starship/settings.json` and
 * seeded with schema defaults when the file is missing.
 */
export const starshipSettings = defineSettings(PLUGIN_NAME, starshipSettingsSchema, { defaults: {} });
