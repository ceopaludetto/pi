import { defineSettings } from "@ceo.paludetto/pi-settings";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

export const PLUGIN_NAME = "@ceo.paludetto/pi-prompt";

export const promptSettingsSchema = Schema.Struct({
	horizontalPadding: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(
		Schema.withDecodingDefault(Effect.succeed(0)),
	),
	promptPrefix: Schema.String.pipe(Schema.withDecodingDefault(Effect.succeed("π"))),
});

export type PromptSettings = typeof promptSettingsSchema.Type;

/**
 * Typed accessor for the pi-prompt settings file.
 *
 * Backed by `~/.pi/agent/settings/@ceo.paludetto/pi-prompt/settings.json` and
 * seeded with schema defaults when the file is missing.
 */
export const promptSettings = defineSettings(PLUGIN_NAME, promptSettingsSchema, { defaults: {} });
