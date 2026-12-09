import * as Schema from "effect/Schema";
import { describe, expect, test } from "vite-plus/test";

import { promptSettingsSchema } from "../../src/configuration";

const decode = Schema.decodeUnknownSync(promptSettingsSchema);

describe("promptSettingsSchema", () => {
	test("defaults settings when omitted", () => {
		expect(decode({})).toEqual({
			horizontalPadding: 0,
			promptPrefix: "π",
		});
	});

	test("accepts a non-negative integer padding", () => {
		expect(decode({ horizontalPadding: 4 })).toEqual({
			horizontalPadding: 4,
			promptPrefix: "π",
		});
	});

	test("accepts a custom prompt prefix", () => {
		expect(decode({ promptPrefix: "❯" })).toEqual({
			horizontalPadding: 0,
			promptPrefix: "❯",
		});
	});

	test("rejects a negative padding", () => {
		expect(() => decode({ horizontalPadding: -1 })).toThrow();
	});

	test("rejects a non-integer padding", () => {
		expect(() => decode({ horizontalPadding: 1.5 })).toThrow();
	});

	test("rejects a non-string prefix", () => {
		expect(() => decode({ promptPrefix: 1 })).toThrow();
	});
});
