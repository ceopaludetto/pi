import * as Schema from "effect/Schema";
import { describe, expect, test } from "vite-plus/test";

import { DEFAULT_STARSHIP_SETTINGS, starshipSettingsSchema } from "../../src/configuration";

const decode = Schema.decodeUnknownSync(starshipSettingsSchema);

describe("starshipSettingsSchema", () => {
	test("defaults the layout when omitted", () => {
		expect(decode({})).toEqual({
			horizontalPadding: 0,
			left: ["starship"],
			right: ["model", "tokens"],
		});
	});

	test("decodes an empty object to the default settings", () => {
		expect(decode({})).toEqual(DEFAULT_STARSHIP_SETTINGS);
	});

	test("accepts status modules in any position", () => {
		expect(decode({ right: ["status:rex-watch", "model", "tokens"] })).toEqual({
			horizontalPadding: 0,
			left: ["starship"],
			right: ["status:rex-watch", "model", "tokens"],
		});
	});

	test("accepts an empty side", () => {
		expect(decode({ left: [] }).left).toEqual([]);
	});

	test("accepts the working module and a padding", () => {
		expect(decode({ horizontalPadding: 2, left: ["starship", "working"] })).toEqual({
			horizontalPadding: 2,
			left: ["starship", "working"],
			right: ["model", "tokens"],
		});
	});

	test("rejects a negative padding", () => {
		expect(() => decode({ horizontalPadding: -1 })).toThrow();
	});

	test("rejects an unknown module", () => {
		expect(() => decode({ right: ["mcp"] })).toThrow();
	});

	test("rejects a status module without a key", () => {
		expect(() => decode({ right: ["status:"] })).toThrow("A status module needs a status key");
	});
});
