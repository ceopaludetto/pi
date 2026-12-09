import type { AgentState, NonEmpty } from "~/utilities/types";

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

export type WatchOptions = {
	/** The screen lines the report will keep; the watch reads at least this many. */
	readonly lines: number;
	/** The total time to watch, from the first call, before the pane is reported as still running. */
	readonly timeoutMilliseconds: number;
};

/**
 * How a watch ended. A settled agent's `reply` is its last message from its session; without it, `screen` is the
 * pane's screen and `replyUnavailable` says why the reply could not be had. A stalled or running pane has the screen.
 */
export type WatchOutcome = {
	readonly status: string;
	readonly screen: string;
	readonly reply?: string;
	readonly replyUnavailable?: string;
};

const SETTLED_PATTERN = /: pi (done|blocked|error)\b/;

/** The first line of an error message, cut to a length a report can carry. */
function firstSentence(message: string): string {
	const line = (message.split("\n")[0] ?? "").trim();

	return line.length > MAXIMUM_REASON_CHARACTERS ? `${line.slice(0, MAXIMUM_REASON_CHARACTERS)}…` : line;
}

/**
 * Waits for the agent in `target` to settle, round by round, then reads its status and screen.
 * Runs requests on `Terminals` directly, so the polls neither run `tool_call` hooks nor appear as tool calls.
 * The whole watch, the wait for the agent to start included, takes at most `options.timeoutMilliseconds`.
 */
export const watchPane = Effect.fn("rex.watch-pane")(function* (target: string, options: WatchOptions) {
	const terminals = yield* Terminals;
	const deadline = (yield* Clock.currentTimeMillis) + options.timeoutMilliseconds;
	const remaining = Effect.map(Clock.currentTimeMillis, (now) => Math.max(0, deadline - now));
	const readLines = Math.max(WATCH_SCREEN_LINES, options.lines);

	// Waits end with an error on timeout, which is expected here and in the rounds below, so their results are not
	// checked.
	const waitForStates = (states: NonEmpty<AgentState>, timeoutMilliseconds: number) =>
		terminals.run({ kind: "Wait", target, condition: { kind: "State", states }, timeoutMilliseconds }).pipe(
			Effect.ignore,
		);

	// The agent may not have picked up its task yet.
	yield* waitForStates(["working"], Math.min(WATCH_START_TIMEOUT_MILLISECONDS, yield* remaining));

	let previousScreen = "";

	while (true) {
		const roundMilliseconds = Math.min(WATCH_ROUND_TIMEOUT_MILLISECONDS, yield* remaining);

		yield* waitForStates(["done", "blocked", "error"], roundMilliseconds);

		const status = yield* terminals.run({ kind: "Status", target });
		const settledState = SETTLED_PATTERN.exec(joinTextContent(status.content))?.[1];

		// A settled agent's own words are the report; the screen is cut, narrow and full of the footer.
		if (settledState) {
			const found = yield* Effect.result(terminals.lastReply(target));

			if (Result.isSuccess(found))
				return { status: settledState, screen: "", reply: found.success.body } satisfies WatchOutcome;

			const read = yield* terminals.run({ kind: "Read", target, lines: readLines });

			return {
				status: settledState,
				screen: joinTextContent(read.content),
				replyUnavailable: firstSentence(found.failure.message),
			} satisfies WatchOutcome;
		}

		const read = yield* terminals.run({ kind: "Read", target, lines: readLines });
		const screen = joinTextContent(read.content);

		// No change across a whole wait round usually means the agent is stuck; a cut short last round proves nothing.
		if (screen === previousScreen && roundMilliseconds === WATCH_ROUND_TIMEOUT_MILLISECONDS)
			return { status: "stalled", screen } satisfies WatchOutcome;

		previousScreen = screen;

		if ((yield* remaining) === 0)
			return { status: "still running", screen } satisfies WatchOutcome;
	}
});
