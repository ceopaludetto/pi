import type { AgentStatus, Condition, Listener, Ports } from "./types";

import { absurd } from "effect/Function";

import { formatDuration } from "./duration";

/** `<block> <elapsed> · <block> <elapsed>`, one entry per watch. */
export function describeWatches(watches: readonly { block: string; startedAt: number }[], now: number): string {
	return watches.map((watch) => `${watch.block} ${formatDuration(now - watch.startedAt)}`).join(" · ");
}

/** How a condition reads in a reply or an error. */
export function describeCondition(condition: Condition): string {
	switch (condition.kind) {
		case "Exit":
			return "its program exiting";

		case "Output":
			return `output matching ${condition.pattern}`;

		case "State":
			return `state ${condition.states.join(" or ")}`;

		case "Port":
			return condition.port === "any" ? "listening on any TCP port" : `listening on TCP port ${condition.port}`;

		default:
			return absurd(condition);
	}
}

/** One line describing a status, as `status`, `list` and `wait` print it. */
export function describeStatus(status: AgentStatus | undefined): string {
	if (status === undefined)
		return "no status reported";

	const who = status.app === undefined ? "" : `${status.app} `;
	const why = status.waitingFor === undefined ? "" : ` on ${status.waitingFor}`;
	const message = status.message === undefined || status.message === "" ? "" : `: ${status.message}`;

	return `${who}${status.state}${why}${message}`;
}

/** The listeners that satisfy `port`: every one for "any", else those on that port at any address. */
export function matchingListeners(ports: Ports, port: number | "any"): readonly Listener[] {
	return port === "any" ? ports.listeners : ports.listeners.filter((listener) => listener.port === port);
}

/** Listeners as a reply names them: "4321 on ::, 9229 on 127.0.0.1". */
export function describeListeners(listeners: readonly Listener[]): string {
	if (listeners.length === 0)
		return "none";

	return listeners.map((listener) => `${listener.port} on ${listener.address}`).join(", ");
}
