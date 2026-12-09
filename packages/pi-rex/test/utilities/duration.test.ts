import { assert, describe, it } from "@effect/vitest";

import { formatDuration } from "~/utilities/duration";

describe("formatDuration", () => {
	it("shows seconds under a minute", () => {
		assert.strictEqual(formatDuration(0), "0s");
		assert.strictEqual(formatDuration(59_999), "59s");
	});

	it("shows minutes and zero-padded seconds from a minute on", () => {
		assert.strictEqual(formatDuration(60_000), "1m00s");
		assert.strictEqual(formatDuration(125_000), "2m05s");
	});
});
