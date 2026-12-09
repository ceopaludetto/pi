import type { AgentState, AgentStatus, NonEmpty, Turn } from "./types";

import { absurd } from "effect/Function";

export type TurnContext = {
	readonly states: NonEmpty<AgentState>;
	readonly sentAt: number;
	readonly isPastStall: boolean;
};

/** Advances `turn` by one polled status; see `Turn`. */
export function stepTurn(
	turn: Extract<Turn, { kind: "Sent" | "Started" }>,
	status: AgentStatus | undefined,
	context: TurnContext,
): Turn {
	const stalled = context.isPastStall;
	const settled = status !== undefined && (context.states as readonly AgentState[]).includes(status.state);

	switch (turn.kind) {
		case "Started":
			return settled ? { kind: "Settled", status } : turn;

		case "Sent":
			if (status === undefined)
				return stalled ? { kind: "Stalled" } : turn;

			if (!settled)
				return { kind: "Started" };

			if (status.updatedAt > context.sentAt && stalled)
				return { kind: "Settled", status };

			return stalled ? { kind: "Stalled" } : turn;

		default:
			return absurd(turn);
	}
}
