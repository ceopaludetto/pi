import type { AgentStatus } from "~/utilities/types";

import { assert, describe, it } from "@effect/vitest";

import { SETTLED_STATES } from "~/configuration/settings";
import { stepTurn } from "~/utilities/turn";

function at(state: AgentStatus["state"], updatedAt: number): AgentStatus {
	return {
		state,
		updatedAt,
		app: "pi",
		message: undefined,
		waitingFor: undefined,
	};
}

const context = (isPastStall: boolean) => ({ states: SETTLED_STATES, sentAt: 100, isPastStall });

describe("stepTurn", () => {
	it("starts on any unsettled state, then settles on a settled one", () => {
		assert.deepStrictEqual(stepTurn({ kind: "Sent" }, at("working", 200), context(false)), { kind: "Started" });
		assert.deepStrictEqual(stepTurn({ kind: "Started" }, at("working", 300), context(true)), { kind: "Started" });

		assert.deepStrictEqual(stepTurn({ kind: "Started" }, at("done", 400), context(true)), {
			kind: "Settled",
			status: at("done", 400),
		});
	});

	it("does not settle on the status from before the input", () => {
		assert.deepStrictEqual(stepTurn({ kind: "Sent" }, at("done", 100), context(false)), { kind: "Sent" });
		assert.deepStrictEqual(stepTurn({ kind: "Sent" }, at("done", 100), context(true)), { kind: "Stalled" });
		assert.deepStrictEqual(stepTurn({ kind: "Sent" }, undefined, context(true)), { kind: "Stalled" });
	});

	it("settles a turn too fast to see from a report newer than the input, once past the stall", () => {
		assert.deepStrictEqual(stepTurn({ kind: "Sent" }, at("done", 150), context(false)), { kind: "Sent" });

		assert.deepStrictEqual(stepTurn({ kind: "Sent" }, at("done", 150), context(true)), {
			kind: "Settled",
			status: at("done", 150),
		});
	});
});
