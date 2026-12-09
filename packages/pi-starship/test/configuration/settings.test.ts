import * as Schema from "effect/Schema";
import { describe, expect, test } from "vite-plus/test";

import { DEFAULT_STARSHIP_SETTINGS, starshipSettingsSchema } from "../../src/configuration";

const decode = Schema.decodeUnknownSync(starshipSettingsSchema);

describe("starshipSettingsSchema", () => {
	test("defaults the layout when omitted", () => {
		expect(decode({})).toEqual({
			left: ["starship"],
			right: ["model", "tokens"],
		});
	});

	test("decodes an empty object to the default settings", () => {
		expect(decode({})).toEqual(DEFAULT_STARSHIP_SETTINGS);
	});

	test("accepts status modules in any position", () => {
		expect(decode({ right: ["status:rex-watch", "model", "tokens"] })).toEqual({
			left: ["starship"],
			right: ["status:rex-watch", "model", "tokens"],
		});
	});

	test("accepts an empty side", () => {
		expect(decode({ left: [] }).left).toEqual([]);
	});

	test("rejects an unknown module", () => {
		expect(() => decode({ right: ["mcp"] })).toThrow();
	});

	test("rejects a status module without a key", () => {
		expect(() => decode({ right: ["status:"] })).toThrow("A status module needs a status key");
	});
});
