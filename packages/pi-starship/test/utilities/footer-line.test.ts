import { stripAnsi } from "@ceo.paludetto/pi-utilities";
import { describe, expect, test } from "vite-plus/test";

import { layoutFooterLine } from "../../src/utilities/footer-line";

describe("layoutFooterLine", () => {
	test("puts the sides against the edges without padding", () => {
		expect(layoutFooterLine("left", "right", 20, 0)).toBe("left           right");
	});

	test("keeps the padding on both sides", () => {
		expect(layoutFooterLine("left", "right", 20, 2)).toBe("  left       right  ");
	});

	test("keeps one space between the sides when they do not fit", () => {
		expect(stripAnsi(layoutFooterLine("left", "right", 8, 0))).toBe("left ...");
	});
});
