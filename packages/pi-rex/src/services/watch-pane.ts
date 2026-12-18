import type { Reply } from "./terminals";
import type { AgentState, NonEmpty, WatchOptions } from "~/utilities/types";

import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";

import { Terminals } from "./terminals";
import {
	MAXIMUM_REASON_CHARACTERS,
	WATCH_ROUND_TIMEOUT_MILLISECONDS,
	WATCH_SCREEN_LINES,
	WATCH_START_TIMEOUT_MILLISECONDS,
} from "~/configuration/settings";
import { joinTextContent } from "~/utilities/content";

/**
 * How a watch ended. A settled agent's `reply` is its last message from its session; without it, `screen` is the
 * pane's screen and `replyUnavailable` says why the reply could not be had. A stalled or running pane, and one whose
 * program ended, has the screen.
 */
export type WatchOutcome = {
	readonly status: string;
	readonly screen: string;
	readonly reply?: string;
	readonly replyUnavailable?: string;
};

const SETTLED_STATES: readonly AgentState[] = ["done", "blocked", "error"];

/** The first line of an error message, cut to a length a report can carry. */
function firstSentence(message: string): string {
	const line = (message.split("\n")[0] ?? "").trim();

	return line.length > MAXIMUM_REASON_CHARACTERS ? `${line.slice(0, MAXIMUM_REASON_CHARACTERS)}…` : line;
}

/** How a wait that ended on the program names it in a report, or undefined when the wait ended otherwise. */
function programEnd(details: Reply["details"] | undefined): string | undefined {
	if (details?.end === "Closed")
		return "closed";

	return details?.end === "Exited" ? `finished (exit ${details.exit})` : undefined;
}

/**
 * Waits for the agent in `target` to settle, round by round, or for the program in the pane to end, then reads its
 * status and screen. A program that ends, such as `gh pr watch` or a test run, is reported with its exit code; a pane
 * whose program reports no agent status is never called stalled, since a quiet command is not a stuck agent.
 * Runs requests on `Terminals` directly, so the polls neither run `tool_call` hooks nor appear as tool calls.
 * The whole watch, the wait for the agent to start included, takes at most `options.timeoutMilliseconds`.
 */
export const watchPane = Effect.fn("rex.watch-pane")(function* (target: string, options: WatchOptions) {
	const terminals = yield* Terminals;
	const deadline = (yield* Clock.currentTimeMillis) + options.timeoutMilliseconds;
	const remaining = Effect.map(Clock.currentTimeMillis, (now) => Math.max(0, deadline - now));
	const readScreen = terminals.run({ kind: "Read", target, lines: Math.max(WATCH_SCREEN_LINES, options.lines) }).pipe(
		Effect.map((read) => joinTextContent(read.content)),
	);

	// A wait that runs out is expected here and in the rounds below; any other failure ends the watch, so a pane that
	// cannot be read is reported instead of polled in a loop.
	const waitFor = (states: NonEmpty<AgentState>, timeoutMilliseconds: number) =>
		terminals.run({ kind: "Wait", target, condition: { kind: "StateOrExit", states }, timeoutMilliseconds }).pipe(
			Effect.map((reply) => reply.details),
			Effect.catchTag("WaitTimedOut", () => Effect.succeed(undefined)),
		);

	const ended = (details: Reply["details"] | undefined) =>
		Effect.gen(function* () {
			const status = programEnd(details);

			if (status === undefined)
				return undefined;

			return { status, screen: status === "closed" ? "" : yield* readScreen } satisfies WatchOutcome;
		});

	// The agent may not have picked up its task yet.
	const start = yield* waitFor(["working"], Math.min(WATCH_START_TIMEOUT_MILLISECONDS, yield* remaining));
	const startEnd = yield* ended(start);

	if (startEnd !== undefined)
		return startEnd;

	let previousScreen = "";

	while (true) {
		const roundMilliseconds = Math.min(WATCH_ROUND_TIMEOUT_MILLISECONDS, yield* remaining);
		const roundEnd = yield* ended(yield* waitFor(["done", "blocked", "error"], roundMilliseconds));

		if (roundEnd !== undefined)
			return roundEnd;

		const state = (yield* terminals.status(target))?.state;

		// A settled agent's own words are the report; the screen is cut, narrow and full of the footer.
		if (state !== undefined && SETTLED_STATES.includes(state)) {
			const found = yield* Effect.result(terminals.lastReply(target));

			if (Result.isSuccess(found))
				return { status: state, screen: "", reply: found.success.body } satisfies WatchOutcome;

			return {
				status: state,
				screen: yield* readScreen,
				replyUnavailable: firstSentence(found.failure.message),
			} satisfies WatchOutcome;
		}

		const screen = yield* readScreen;

		// No change across a whole wait round usually means the agent is stuck; a cut short last round proves nothing.
		if (state !== undefined && screen === previousScreen && roundMilliseconds === WATCH_ROUND_TIMEOUT_MILLISECONDS)
			return { status: "stalled", screen } satisfies WatchOutcome;

		previousScreen = screen;

		if ((yield* remaining) === 0)
			return { status: "still running", screen } satisfies WatchOutcome;
	}
});
