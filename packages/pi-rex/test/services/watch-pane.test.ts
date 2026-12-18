import type { Reply } from "~/services/terminals";
import type { AgentState, TerminalRequest } from "~/utilities/types";

import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import { TestClock } from "effect/testing";

import { NoReplyYet, NoSuchPane, WaitTimedOut } from "~/configuration/errors";
import { Terminals } from "~/services/terminals";
import { watchPane } from "~/services/watch-pane";

const textReply = (text: string): Reply => ({ content: [{ type: "text", text }], details: {} });

type Answers = {
	/** The state each status call finds; undefined for a pane whose program reports none. */
	readonly status?: (AgentState | undefined)[];
	readonly screen?: string[];
	/** Whether a wait takes the whole time it was given, as it does when the agent does not reach the state. */
	readonly waitsElapse?: boolean;
	/** The details of the wait that ends at once, by the order of the waits; the others time out. */
	readonly waitEnds?: (Reply["details"] | undefined)[];
	readonly statusFails?: boolean;
	/** The body of the last reply of the agent; absent leaves the agent with none to read. */
	readonly reply?: string;
};

/** A request the fake logs: the terminal requests, and the status and reply calls. */
type Logged = TerminalRequest | { readonly kind: "StatusOf"; readonly target: string };

const timedOut = new WaitTimedOut({ action: "wait", label: "agent", awaited: "state done", seconds: 600, last: "" });

const noReply = new NoReplyYet({ label: "agent", file: "/sessions/one.jsonl" });

function fakeTerminals(answers: Answers, requests: Ref.Ref<readonly Logged[]>) {
	return Terminals.of({
		lastReply: (target) =>
			Effect.gen(function* () {
				yield* Ref.update(requests, (all) => [...all, { kind: "Reply" as const, target }]);

				if (answers.reply === undefined)
					return yield* noReply;

				return {
					label: "agent",
					block: "block:new",
					status: undefined,
					session: "one",
					file: "/sessions/one.jsonl",
					timestamp: undefined,
					stopReason: undefined,
					body: answers.reply,
				};
			}),
		status: (target) =>
			Effect.gen(function* () {
				yield* Ref.update(requests, (all) => [...all, { kind: "StatusOf" as const, target }]);

				if (answers.statusFails === true)
					return yield* new NoSuchPane({ action: "status", target, panes: [] });

				const state = answers.status?.shift();

				if (state === undefined)
					return undefined;

				return { state, updatedAt: 0, app: "pi", message: undefined, waitingFor: undefined };
			}),
		run: (request) =>
			Effect.gen(function* () {
				yield* Ref.update(requests, (all) => [...all, request]);

				switch (request.kind) {
					case "Wait": {
						const end = answers.waitEnds?.shift();

						if (end !== undefined)
							return { content: [], details: end };

						if (answers.waitsElapse === true)
							yield* TestClock.adjust(request.timeoutMilliseconds);

						return yield* timedOut;
					}

					case "Read":
						return textReply(answers.screen?.shift() ?? "");

					default:
						return yield* Effect.die(new Error(`unexpected ${request.kind}`));
				}
			}),
	});
}

const START_AND_TWO_ROUNDS = 60_000 + 2 * 600_000;

function run(answers: Answers, options: { lines: number; timeoutMilliseconds: number }) {
	return Effect.gen(function* () {
		const requests = yield* Ref.make<readonly Logged[]>([]);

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
	it.effect("waits for the agent to start, then for a settled state, and reports its last reply, not the screen", () =>
		Effect.gen(function* () {
			const { outcome, requests } = yield* run(
				{ status: ["done"], screen: ["answer"], reply: "DONE https://example.test/pull/1" },
				{ lines: 18, timeoutMilliseconds: 3_000_000 },
			);

			assert.deepStrictEqual(outcome, { status: "done", screen: "", reply: "DONE https://example.test/pull/1" });

			assert.deepStrictEqual(requests, [
				{
					kind: "Wait",
					target: "agent",
					condition: { kind: "StateOrExit", states: ["working"] },
					timeoutMilliseconds: 60_000,
				},
				{
					kind: "Wait",
					target: "agent",
					condition: { kind: "StateOrExit", states: ["done", "blocked", "error"] },
					timeoutMilliseconds: 600_000,
				},
				{ kind: "StatusOf", target: "agent" },
				{ kind: "Reply", target: "agent" },
			]);
		}));

	it.effect("falls back to the screen, with the reason, when the reply cannot be read", () =>
		Effect.gen(function* () {
			const { outcome, requests } = yield* run(
				{ status: ["done"], screen: ["answer"] },
				{ lines: 18, timeoutMilliseconds: 3_000_000 },
			);

			assert.deepStrictEqual(outcome, {
				status: "done",
				screen: "answer",
				replyUnavailable:
					"rex reply: the session of \"agent\" (/sessions/one.jsonl) holds no reply from its agent yet.",
			});

			assert.deepStrictEqual(requests.slice(-2), [
				{ kind: "Reply", target: "agent" },
				{ kind: "Read", target: "agent", lines: 60 },
			]);
		}));

	it.effect("reads at least the lines the report keeps when it falls back to the screen", () =>
		Effect.gen(function* () {
			const { requests } = yield* run(
				{ status: ["done"], screen: ["answer"] },
				{ lines: 150, timeoutMilliseconds: 3_000_000 },
			);

			assert.deepStrictEqual(requests.at(-1), { kind: "Read", target: "agent", lines: 150 });
		}));

	it.effect("reports a program that ends with its exit code and screen, without asking for a status", () =>
		Effect.gen(function* () {
			const { outcome, requests } = yield* run(
				{ waitEnds: [undefined, { end: "Exited", exit: 1 }], screen: ["checks failed"] },
				{ lines: 18, timeoutMilliseconds: 3_000_000 },
			);

			assert.deepStrictEqual(outcome, { status: "finished (exit 1)", screen: "checks failed" });
			assert.isUndefined(requests.find((request) => request.kind === "StatusOf"));
		}));

	it.effect("reports a program that ended while the watch waited for it to start", () =>
		Effect.gen(function* () {
			const { outcome, waits } = yield* run(
				{ waitEnds: [{ end: "Exited", exit: 0 }], screen: ["all checks passed"] },
				{ lines: 18, timeoutMilliseconds: 3_000_000 },
			);

			assert.deepStrictEqual(outcome, { status: "finished (exit 0)", screen: "all checks passed" });
			assert.deepStrictEqual(waits, [60_000]);
		}));

	it.effect("reports a pane that closed without reading it", () =>
		Effect.gen(function* () {
			const { outcome, requests } = yield* run(
				{ waitEnds: [undefined, { end: "Closed" }] },
				{ lines: 18, timeoutMilliseconds: 3_000_000 },
			);

			assert.deepStrictEqual(outcome, { status: "closed", screen: "" });
			assert.isUndefined(requests.find((request) => request.kind === "Read"));
		}));

	it.effect("reports a stall when a whole round leaves the screen unchanged", () =>
		Effect.gen(function* () {
			const { outcome, requests } = yield* run(
				{ status: ["working", "working"], screen: ["same", "same"], waitsElapse: true, reply: "old" },
				{ lines: 18, timeoutMilliseconds: 3_000_000 },
			);

			assert.deepStrictEqual(outcome, { status: "stalled", screen: "same" });
			assert.isUndefined(requests.find((request) => request.kind === "Reply"));
		}));

	it.effect("never calls a quiet command stalled, since its pane reports no agent", () =>
		Effect.gen(function* () {
			const { outcome } = yield* run(
				{ status: [undefined, undefined], screen: ["same", "same"], waitsElapse: true },
				{ lines: 18, timeoutMilliseconds: START_AND_TWO_ROUNDS },
			);

			assert.deepStrictEqual(outcome, { status: "still running", screen: "same" });
		}));

	it.effect("gives up with the last screen once the total time is used", () =>
		Effect.gen(function* () {
			const { outcome, waits } = yield* run(
				{ status: ["working", "working"], screen: ["one", "two"], waitsElapse: true },
				{ lines: 18, timeoutMilliseconds: START_AND_TWO_ROUNDS },
			);

			assert.deepStrictEqual(outcome, { status: "still running", screen: "two" });
			assert.deepStrictEqual(waits, [60_000, 600_000, 600_000]);
		}));

	it.effect("cuts the last round short, and does not call it a stall when the screen is unchanged", () =>
		Effect.gen(function* () {
			const { outcome, waits } = yield* run(
				{ status: ["working", "working"], screen: ["same", "same"], waitsElapse: true },
				{ lines: 18, timeoutMilliseconds: 900_000 },
			);

			assert.deepStrictEqual(outcome, { status: "still running", screen: "same" });
			assert.deepStrictEqual(waits, [60_000, 600_000, 240_000]);
		}));

	it.effect("never waits longer than the total time, the wait for the start included", () =>
		Effect.gen(function* () {
			const { outcome, waits } = yield* run(
				{ status: ["working"], screen: ["x"], waitsElapse: true },
				{ lines: 18, timeoutMilliseconds: 30_000 },
			);

			assert.deepStrictEqual(outcome, { status: "still running", screen: "x" });
			assert.deepStrictEqual(waits, [30_000, 0]);
		}));

	it.effect("passes a failed status call up", () =>
		Effect.gen(function* () {
			const requests = yield* Ref.make<readonly Logged[]>([]);

			const exit = yield* Effect.exit(
				watchPane("agent", { lines: 18, timeoutMilliseconds: 3_000_000 }).pipe(
					Effect.provideService(Terminals, fakeTerminals({ statusFails: true }, requests)),
				),
			);

			assert.isTrue(exit._tag === "Failure");
		}));
});
