import { assert, describe, it } from "@effect/vitest";

import { cleanScreen } from "~/utilities/screen";

describe("cleanScreen", () => {
	it("drops blank lines and horizontal rules, and keeps the last lines", () => {
		const screen = ["a", "", "─────", "b", "  ", "c", "d"].join("\n");

		assert.strictEqual(cleanScreen(screen, 3), "b\nc\nd");
		assert.strictEqual(cleanScreen(screen, 18), "a\nb\nc\nd");
	});
});
