import { assert, describe, it } from "@effect/vitest";

import { specification } from "~/configuration/specification";

describe("specification", () => {
	it("declares one tool, rex, and the /background command", () => {
		assert.deepStrictEqual(Object.keys(specification.tools), ["rex"]);
		assert.deepStrictEqual(Object.keys(specification.commands), ["background"]);
		assert.deepStrictEqual(specification.events, {});
	});

	it("tells the model about watch: prefer it for supervising, and do not poll what it watches", () => {
		const { description, promptGuidelines } = specification.tools.rex;

		assert.include(description, "use watch");
		assert.include(promptGuidelines.join(" "), "Use rex watch instead of rex wait or rex send with wait: true");
		assert.include(promptGuidelines.join(" "), "Do not poll panes that rex watch is watching");
		assert.include(promptGuidelines.join(" "), "rex open's anchor");
		assert.include(description, "Name a new tab with tab");
		assert.include(description, "move panes between tabs");
		assert.include(description, "close a tab with close and tab");
		assert.include(description, "prompt");
		assert.include(promptGuidelines.join(" "), "rex watch with blocks");
		assert.include(promptGuidelines.join(" "), "force");
		assert.strictEqual(specification.tools.rex.executionMode, "sequential");
	});

	it("tells the model to use reply, not read, for what an agent said last, and that list shows tabs", () => {
		const { description, promptGuidelines } = specification.tools.rex;

		assert.include(description, "to read what a Pi agent said last");
		assert.include(description, "use reply");
		assert.include(description, "List shows the tab of each pane");
		assert.include(promptGuidelines.join(" "), "Use rex reply, not rex read");
	});
});
