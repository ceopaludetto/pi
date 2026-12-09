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
	});

	it("rejects unknown actions and out of range values", () => {
		assert.isFalse(Value.Check(rexParameters, { action: "explode" }));
		assert.isFalse(Value.Check(rexParameters, { action: "read", lines: 5000 }));
		assert.isFalse(Value.Check(rexParameters, { action: "wait", states: ["sleeping"] }));
		assert.isFalse(Value.Check(rexParameters, { action: "watch", block: "agent", timeout: 20_000 }));
		assert.isFalse(Value.Check(rexParameters, { action: "open", tab: "" }));
	});

	it("describes the watch action and the parameters it reuses", () => {
		const { properties }: { properties: Record<string, { description: string }> } = JSON.parse(
			JSON.stringify(rexParameters),
		);

		assert.include(properties.action?.description, "watch: return at once");
		assert.include(properties.block?.description, "watch");
		assert.include(properties.lines?.description, "watch");
		assert.include(properties.timeout?.description, "the total seconds to watch");
	});
});
