import { describe, expect, test } from "vite-plus/test";

import { DEFAULT_STARSHIP_SETTINGS, starshipSettingsSchema } from "../../src/configuration";

describe("starshipSettingsSchema", () => {
	test("defaults the layout when omitted", () => {
		expect(starshipSettingsSchema.parse({})).toEqual({
			left: ["starship"],
			right: ["model", "tokens"],
		});
	});

	test("prefaults an undefined input to the schema defaults", () => {
		expect(starshipSettingsSchema.parse(undefined)).toEqual(DEFAULT_STARSHIP_SETTINGS);
	});

	test("accepts status modules in any position", () => {
		expect(starshipSettingsSchema.parse({ right: ["status:rex-watch", "model", "tokens"] })).toEqual({
			left: ["starship"],
			right: ["status:rex-watch", "model", "tokens"],
		});
	});

	test("accepts an empty side", () => {
		expect(starshipSettingsSchema.parse({ left: [] }).left).toEqual([]);
	});

	test("rejects an unknown module", () => {
		expect(() => starshipSettingsSchema.parse({ right: ["mcp"] })).toThrow();
	});

	test("rejects a status module without a key", () => {
		expect(() => starshipSettingsSchema.parse({ right: ["status:"] })).toThrow();
	});
});
