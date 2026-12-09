import type { AgentState, NonEmpty } from "~/utilities/types";

import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import { Terminals } from "./terminals";
import {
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

export type WatchOutcome = {
	readonly status: string;
	readonly screen: string;
};

const SETTLED_PATTERN = /: pi (done|blocked|error)\b/;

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
		const read = yield* terminals.run({ kind: "Read", target, lines: readLines });
		const screen = joinTextContent(read.content);
		const settledState = SETTLED_PATTERN.exec(joinTextContent(status.content))?.[1];

		if (settledState)
			return { status: settledState, screen } satisfies WatchOutcome;

		// No change across a whole wait round usually means the agent is stuck; a cut short last round proves nothing.
		if (screen === previousScreen && roundMilliseconds === WATCH_ROUND_TIMEOUT_MILLISECONDS)
			return { status: "stalled", screen } satisfies WatchOutcome;

		previousScreen = screen;

		if ((yield* remaining) === 0)
			return { status: "still running", screen } satisfies WatchOutcome;
	}
});
