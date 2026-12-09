import { assert, describe, it } from "@effect/vitest";

import { describeCondition, describeListeners, describeStatus, describeWatches } from "~/utilities/descriptions";

describe("describeWatches", () => {
	it("lists each block with its elapsed time, separated by a dot", () => {
		const watches = [{ block: "A1", startedAt: 0 }, { block: "A2", startedAt: 30_000 }];

		assert.strictEqual(describeWatches(watches, 65_000), "A1 1m05s · A2 35s");
	});
});

describe("describeStatus", () => {
	it("names the app, the state, what it waits for and its message", () => {
		const status = {
			state: "blocked",
			updatedAt: 1,
			app: "pi",
			message: "Need input",
			waitingFor: "question",
		} as const;

		assert.strictEqual(describeStatus(status), "pi blocked on question: Need input");
		assert.strictEqual(describeStatus(undefined), "no status reported");
	});
});

describe("describeCondition and describeListeners", () => {
	it("reads a condition as a reply names it", () => {
		assert.strictEqual(describeCondition({ kind: "Exit" }), "its program exiting");
		assert.strictEqual(describeCondition({ kind: "Port", port: "any" }), "listening on any TCP port");
		assert.strictEqual(describeCondition({ kind: "Port", port: 80 }), "listening on TCP port 80");
		assert.strictEqual(describeCondition({ kind: "State", states: ["done", "error"] }), "state done or error");
	});

	it("lists the listeners, or none", () => {
		assert.strictEqual(describeListeners([]), "none");

		assert.strictEqual(
			describeListeners([{ port: 4321, address: "::", processIdentifier: 1 }]),
			"4321 on ::",
		);
	});
});
