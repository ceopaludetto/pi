import { Buffer } from "node:buffer";

import { assert, describe, it } from "@effect/vitest";
import * as Schema from "effect/Schema";

import { cutReplyNote, lastLines, omittedNote } from "~/utilities/output";

describe("lastLines", () => {
	it.prop(
		"keeps min(n, total) trailing lines and counts the rest",
		[Schema.Array(Schema.String), Schema.Int],
		([raw, seed]) => {
			const all = raw.map((line) => line.replaceAll("\n", ""));
			const count = 1 + (Math.abs(seed) % 50);
			const total = Math.max(1, all.length); // "" is one empty line
			const shown = lastLines(`${all.join("\n")}\n`, count); // capture output always ends with a newline

			assert.strictEqual(shown.omitted, Math.max(0, total - count));
			assert.strictEqual(shown.text.split("\n").length, Math.min(count, total));
			assert.isTrue(all.join("\n").endsWith(shown.text));
		},
	);

	it("caps a reply at Pi's 50 KB, keeping the end, and says so", () => {
		const screen = `${"x".repeat(200_000)}\nlast line\n`;
		const shown = lastLines(screen, 40);

		assert.isAtMost(Buffer.byteLength(shown.text), 50 * 1024);
		assert.isTrue(shown.text.endsWith("last line"));
		assert.include(omittedNote(shown), "[showing the last 50.0KB of 195.3KB");
	});
});

describe("cutReplyNote", () => {
	it("is empty for a reply that was not cut", () => {
		assert.strictEqual(cutReplyNote({ text: "a", omitted: 0, cutFrom: undefined }, "/s/f.jsonl"), "");
	});

	it("says how much was kept and where all of it is", () => {
		const shown = lastLines(`${"x".repeat(200_000)}\nlast`, Number.MAX_SAFE_INTEGER);

		assert.strictEqual(
			cutReplyNote(shown, "/s/f.jsonl"),
			[
				"[showing the last 50.0KB of 195.3KB of the reply; 1 earlier lines omitted;",
				" the session file /s/f.jsonl has all of it]\n",
			].join(""),
		);
	});
});

describe("omittedNote", () => {
	it("is empty when nothing was left out, and counts the lines otherwise", () => {
		assert.strictEqual(omittedNote({ text: "a", omitted: 0, cutFrom: undefined }), "");
		assert.strictEqual(omittedNote({ text: "a", omitted: 3, cutFrom: undefined }), "[3 earlier lines omitted]\n");
	});
});
