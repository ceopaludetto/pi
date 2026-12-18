import type { AgentState, AgentStatus, Condition, LastReply, Listener, Ports } from "./types";

import { absurd } from "effect/Function";

import { formatDuration } from "./duration";
import { cutReplyNote, lastLines } from "./output";
import { DEFAULT_TAB_LABEL_PATTERN } from "~/configuration/settings";

/** A watch or a sleep as `/background` lists it. */
export type BackgroundEntry
	= | { readonly kind: "Pane"; readonly name: string; readonly startedAt: number }
		| {
			readonly kind: "Sleep";
			readonly name: string;
			readonly startedAt: number;
			/** Epoch milliseconds, by the Effect clock. */
			readonly endsAt: number;
		};

/** `agent 12s` for a watched pane, `sleep ci 1m00s, wakes in 4m00s` for a sleep. */
export function describeBackgroundEntry(entry: BackgroundEntry, now: number): string {
	const elapsed = formatDuration(now - entry.startedAt);

	if (entry.kind === "Pane")
		return `${entry.name} ${elapsed}`;

	// Rounded up, so a sleep that just started shows its whole length.
	const left = Math.ceil(Math.max(0, entry.endsAt - now) / 1000) * 1000;

	return `sleep ${entry.name} ${elapsed}, wakes in ${formatDuration(left)}`;
}

/** Every entry, joined with ` · `. */
export function describeBackground(entries: readonly BackgroundEntry[], now: number): string {
	return entries.map((entry) => describeBackgroundEntry(entry, now)).join(" · ");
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

		case "StateOrExit":
			return `state ${condition.states.join(" or ")}, or its program exiting`;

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

/**
 * How `list` shows a pane's tab: ` [tab "name"]`, or nothing for a tab nobody named (Rex calls it "Window" and the
 * end of its id) and for a tab named like the pane, which is how `open` names them.
 */
export function describeTab(tab: string | undefined, paneLabel: string): string {
	if (tab === undefined || tab === paneLabel || DEFAULT_TAB_LABEL_PATTERN.test(tab))
		return "";

	return ` [tab "${tab}"]`;
}

/**
 * An agent's last reply as `reply` and the watch report give it: the text, cut to Pi's output limit with the session
 * `file` named when it is longer, after a note for each thing that makes it less than the answer to the last prompt.
 */
export function describeLastReply(reply: LastReply, file: string, state: AgentState | undefined): string {
	const notes: string[] = [];

	if (state === "working")
		notes.push("The agent is still working; this may not be its final message.");

	if (reply.kind === "Failed") {
		const why = reply.errorMessage === undefined ? "" : `: ${reply.errorMessage}`;

		notes.push(`The agent's last message ended with ${reply.stopReason}${why}, and has no text.`);

		return notes.map((note) => `[${note}]`).join("\n");
	}

	if (reply.promptPending)
		notes.push("The latest prompt has no reply yet; this is the one before it.");

	if (reply.stopReason === "error" || reply.stopReason === "aborted")
		notes.push(`This reply ended with ${reply.stopReason}.`);

	const shown = lastLines(reply.text, Number.MAX_SAFE_INTEGER);
	const head = notes.map((note) => `[${note}]\n`).join("");

	return head + cutReplyNote(shown, file) + shown.text;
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
