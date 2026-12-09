import { assert, describe, it } from "@effect/vitest";
import { Value } from "typebox/value";

import { rexParameters } from "~/configuration/parameters";

describe("rexParameters", () => {
	it("accepts the calls the rex skill makes, the watch action included", () => {
		assert.isTrue(Value.Check(rexParameters, { action: "wait", block: "dev", port: "any", timeout: 30 }));
		assert.isTrue(Value.Check(rexParameters, { action: "send", block: "a", text: "x", keys: ["enter"], wait: true }));
		assert.isTrue(Value.Check(rexParameters, { action: "watch", block: "agent", lines: 18, timeout: 3000 }));
		assert.isTrue(Value.Check(rexParameters, { action: "open", placement: "tab", tab: "Wave 1" }));
		assert.isTrue(Value.Check(rexParameters, { action: "open", placement: "below", anchor: "A1" }));
		assert.isTrue(Value.Check(rexParameters, { action: "rename", block: "A1", tab: "Wave 1" }));
		assert.isTrue(Value.Check(rexParameters, { action: "move", block: "A2", anchor: "A1", placement: "below" }));
		assert.isTrue(Value.Check(rexParameters, { action: "close", block: "A1", tab: true, force: true }));
		assert.isTrue(Value.Check(rexParameters, { action: "watch", blocks: ["A1", "A2"] }));
		assert.isTrue(Value.Check(rexParameters, { action: "reply", block: "A1" }));

		assert.isTrue(
			Value.Check(rexParameters, { action: "open", command: "pi", prompt: "Go", startTimeout: 30, watch: true }),
		);
	});

	it("rejects unknown actions and out of range values", () => {
		assert.isFalse(Value.Check(rexParameters, { action: "explode" }));
		assert.isFalse(Value.Check(rexParameters, { action: "read", lines: 5000 }));
		assert.isFalse(Value.Check(rexParameters, { action: "wait", states: ["sleeping"] }));
		assert.isFalse(Value.Check(rexParameters, { action: "watch", block: "agent", timeout: 20_000 }));
		assert.isFalse(Value.Check(rexParameters, { action: "open", tab: "" }));
		assert.isFalse(Value.Check(rexParameters, { action: "close", block: "A1", tab: 5 }));
		assert.isFalse(Value.Check(rexParameters, { action: "watch", blocks: [] }));
		assert.isFalse(Value.Check(rexParameters, { action: "open", prompt: "Go", startTimeout: 5000 }));
	});

	it("describes the watch action and the parameters it reuses", () => {
		const { properties }: { properties: Record<string, { description: string }> } = JSON.parse(
			JSON.stringify(rexParameters),
		);

		assert.include(properties.action?.description, "watch: return at once");
		assert.include(properties.block?.description, "watch");
		assert.include(properties.lines?.description, "watch");
		assert.include(properties.timeout?.description, "the total seconds to watch");
		assert.include(properties.action?.description, "reply: the last message of the Pi agent in a pane");
		assert.include(properties.block?.description, "reply");
	});
});
