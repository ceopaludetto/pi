import type { Reply } from "~/services/terminals";
import type { TerminalRequest } from "~/utilities/types";

import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import { TestClock } from "effect/testing";

import { NoSuchPane, RexFailed } from "~/configuration/errors";
import { Terminals } from "~/services/terminals";
import { watchPane } from "~/services/watch-pane";

const textReply = (text: string): Reply => ({ content: [{ type: "text", text }], details: {} });

type Answers = {
	readonly status?: string[];
	readonly screen?: string[];
	/** Whether a wait takes the whole time it was given, as it does when the agent does not reach the state. */
	readonly waitsElapse?: boolean;
	readonly statusFails?: boolean;
};

const timedOut = new RexFailed({ commandArguments: ["wait"], code: -1, standardError: "", killed: true });

function fakeTerminals(answers: Answers, requests: Ref.Ref<readonly TerminalRequest[]>) {
	return Terminals.of({
		run: (request) =>
			Effect.gen(function* () {
				yield* Ref.update(requests, (all) => [...all, request]);

				switch (request.kind) {
					case "Wait":
						if (answers.waitsElapse === true)
							yield* TestClock.adjust(request.timeoutMilliseconds);

						return yield* timedOut;

					case "Status":
						if (answers.statusFails === true)
							return yield* new NoSuchPane({ action: "status", target: request.target, panes: [] });

						return textReply(answers.status?.shift() ?? "no status");

					case "Read":
						return textReply(answers.screen?.shift() ?? "");

					default:
						return yield* Effect.die(new Error(`unexpected ${request.kind}`));
				}
			}),
	});
}

const settledPi = `"agent" (block:new): pi done: fixed; running pi.`;
const START_AND_TWO_ROUNDS = 60_000 + 2 * 600_000;

function run(answers: Answers, options: { lines: number; timeoutMilliseconds: number }) {
	return Effect.gen(function* () {
		const requests = yield* Ref.make<readonly TerminalRequest[]>([]);

		const outcome = yield* watchPane("agent", options).pipe(
			Effect.provideService(Terminals, fakeTerminals(answers, requests)),
		);

		const waits = (yield* Ref.get(requests)).flatMap(
			(request) => request.kind === "Wait" ? [request.timeoutMilliseconds] : [],
		);

		return { outcome, requests: yield* Ref.get(requests), waits };
	});
}

describe("watchPane", () => {
	it.effect("waits for the agent to start, then for a settled state, and reports the state and screen", () =>
		Effect.gen(function* () {
			const { outcome, requests } = yield* run(
				{ status: [settledPi], screen: ["answer"] },
				{ lines: 18, timeoutMilliseconds: 3_000_000 },
			);

			assert.deepStrictEqual(outcome, { status: "done", screen: "answer" });

			assert.deepStrictEqual(requests, [
				{
					kind: "Wait",
					target: "agent",
					condition: { kind: "State", states: ["working"] },
					timeoutMilliseconds: 60_000,
				},
				{
					kind: "Wait",
					target: "agent",
					condition: { kind: "State", states: ["done", "blocked", "error"] },
					timeoutMilliseconds: 600_000,
				},
				{ kind: "Status", target: "agent" },
				{ kind: "Read", target: "agent", lines: 60 },
			]);
		}));

	it.effect("reads at least the lines the report keeps", () =>
		Effect.gen(function* () {
			const { requests } = yield* run(
				{ status: [settledPi], screen: ["answer"] },
				{ lines: 150, timeoutMilliseconds: 3_000_000 },
			);

			assert.deepStrictEqual(requests.at(-1), { kind: "Read", target: "agent", lines: 150 });
		}));

	it.effect("reports a stall when a whole round leaves the screen unchanged", () =>
		Effect.gen(function* () {
			const { outcome } = yield* run(
				{ status: ["pi working", "pi working"], screen: ["same", "same"], waitsElapse: true },
				{ lines: 18, timeoutMilliseconds: 3_000_000 },
			);

			assert.deepStrictEqual(outcome, { status: "stalled", screen: "same" });
		}));

	it.effect("gives up with the last screen once the total time is used", () =>
		Effect.gen(function* () {
			const { outcome, waits } = yield* run(
				{ status: ["pi working", "pi working"], screen: ["one", "two"], waitsElapse: true },
				{ lines: 18, timeoutMilliseconds: START_AND_TWO_ROUNDS },
			);

			assert.deepStrictEqual(outcome, { status: "still running", screen: "two" });
			assert.deepStrictEqual(waits, [60_000, 600_000, 600_000]);
		}));

	it.effect("cuts the last round short, and does not call it a stall when the screen is unchanged", () =>
		Effect.gen(function* () {
			const { outcome, waits } = yield* run(
				{ status: ["pi working", "pi working"], screen: ["same", "same"], waitsElapse: true },
				{ lines: 18, timeoutMilliseconds: 900_000 },
			);

			assert.deepStrictEqual(outcome, { status: "still running", screen: "same" });
			assert.deepStrictEqual(waits, [60_000, 600_000, 240_000]);
		}));

	it.effect("never waits longer than the total time, the wait for the start included", () =>
		Effect.gen(function* () {
			const { outcome, waits } = yield* run(
				{ status: ["pi working"], screen: ["x"], waitsElapse: true },
				{ lines: 18, timeoutMilliseconds: 30_000 },
			);

			assert.deepStrictEqual(outcome, { status: "still running", screen: "x" });
			assert.deepStrictEqual(waits, [30_000, 0]);
		}));

	it.effect("passes a failed status call up", () =>
		Effect.gen(function* () {
			const requests = yield* Ref.make<readonly TerminalRequest[]>([]);

			const exit = yield* Effect.exit(
				watchPane("agent", { lines: 18, timeoutMilliseconds: 3_000_000 }).pipe(
					Effect.provideService(Terminals, fakeTerminals({ statusFails: true }, requests)),
				),
			);

			assert.isTrue(exit._tag === "Failure");
		}));
});
