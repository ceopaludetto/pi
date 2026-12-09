import { assert, describe, it } from "@effect/vitest";

import { joinTextContent } from "~/utilities/content";

describe("joinTextContent", () => {
	it("joins the text blocks with newlines and skips the others", () => {
		const content = [{ type: "text", text: "a" }, { type: "image" }, { type: "text", text: "b" }];

		assert.strictEqual(joinTextContent(content), "a\nb");
	});
});
