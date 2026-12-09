import { defineSettings } from "@ceo.paludetto/pi-settings";
import { z } from "zod";

export const PLUGIN_NAME = "@ceo.paludetto/pi-starship";

export const STATUS_MODULE_PREFIX = "status:";

const builtinModuleNameSchema = z.enum(["starship", "model", "tokens"]);

const statusModuleNameSchema = z
	.templateLiteral([STATUS_MODULE_PREFIX, z.string()])
	.refine((name) => name.length > STATUS_MODULE_PREFIX.length, "A status module needs a status key");

export const moduleNameSchema = z.union([builtinModuleNameSchema, statusModuleNameSchema]);

export const starshipSettingsSchema = z
	.object({
		left: z.array(moduleNameSchema).default(["starship"]),
		right: z.array(moduleNameSchema).default(["model", "tokens"]),
	})
	.prefault({});

export type BuiltinModuleName = z.infer<typeof builtinModuleNameSchema>;
export type StatusModuleName = z.infer<typeof statusModuleNameSchema>;
export type ModuleName = z.infer<typeof moduleNameSchema>;
export type StarshipSettings = z.infer<typeof starshipSettingsSchema>;

export const DEFAULT_STARSHIP_SETTINGS: StarshipSettings = starshipSettingsSchema.parse(undefined);

/**
 * Typed accessor for the pi-starship settings file.
 *
 * Backed by `~/.pi/agent/settings/@ceo.paludetto/pi-starship/settings.json` and
 * seeded with schema defaults when the file is missing.
 */
export const starshipSettings = defineSettings(PLUGIN_NAME, starshipSettingsSchema, { defaults: {} });
