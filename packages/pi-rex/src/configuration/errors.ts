import type { Action, Pane } from "~/utilities/types";

import * as Data from "effect/Data";

import { COMMAND_TIMEOUT_MILLISECONDS } from "./settings";

type Targeted = "open" | "move" | "read" | "send" | "wait" | "status" | "rename" | "focus" | "close" | "reply";

function describePanes(panes: readonly Pane[]): string {
	return panes.length === 0 ? "none" : panes.map((pane) => `${pane.label || "(no label)"} ${pane.block}`).join(", ");
}

/** The parameters of a `rex` call do not describe a request. */
export class InvalidRequest extends Data.TaggedError("InvalidRequest")<{
	readonly action: Action;
	readonly reason: string;
}> {
	public override get message() {
		return `rex ${this.action}: ${this.reason}`;
	}
}

/** A rex CLI call exited nonzero, timed out, was aborted or failed to start. */
export class RexFailed extends Data.TaggedError("RexFailed")<{
	readonly commandArguments: readonly string[];
	readonly code: number;
	readonly standardError: string;
	readonly killed: boolean;
}> {
	public override get message() {
		const reason = this.killed
			? `stopped after ${COMMAND_TIMEOUT_MILLISECONDS / 1000} s or by an abort`
			: `exited ${this.code}`;

		return `rex ${this.commandArguments.join(" ")} ${reason}: ${this.standardError.trim() || "(no stderr)"}`;
	}
}

export class NotInRex extends Data.TaggedError("NotInRex")<{
	readonly action: "open" | "list" | "rename" | "move" | "close";
}> {
	public override get message() {
		return [
			`rex ${this.action}: this Pi does not run in a Rex terminal (REX_BLOCK is unset),`,
			" so it has no session to work in. Start Pi from a Rex terminal.",
		].join("");
	}
}

/** Rex answered a call with output its schema does not describe: a Rex version this tool does not know. */
export class UnexpectedOutput extends Data.TaggedError("UnexpectedOutput")<{
	readonly commandArguments: readonly string[];
	readonly reason: string;
}> {
	public override get message() {
		return [
			`rex ${this.commandArguments.join(" ")}: output did not decode (${this.reason.slice(0, 300)}).`,
			" Check `rex version`; this tool may need updating for it.",
		].join("");
	}
}

/** The wait ran out; nothing was stopped, and the condition may still come. */
export class WaitTimedOut extends Data.TaggedError("WaitTimedOut")<{
	readonly action: "wait" | "send";
	readonly label: string;
	readonly awaited: string;
	readonly seconds: number;
	readonly last: string;
}> {
	public override get message() {
		return [
			`rex ${this.action}: "${this.label}" did not reach ${this.awaited} within ${this.seconds} s`,
			` (last: ${this.last}). Nothing was stopped; wait again with a longer timeout, or read it.`,
		].join("");
	}
}

/** No status report followed the input, so it may not have reached an agent. */
export class PromptStalled extends Data.TaggedError("PromptStalled")<{
	readonly label: string;
	readonly seconds: number;
	readonly last: string;
}> {
	public override get message() {
		return [
			`rex send: "${this.label}" reported no new status within ${this.seconds} s of the input`,
			` (last: ${this.last}), so the input was typed but may not have started a turn:`,
			" the pane may not run an agent that reports status, or it was busy. Read it before sending again.",
		].join("");
	}
}

export class NoSuchPane extends Data.TaggedError("NoSuchPane")<{
	readonly action: Targeted;
	readonly target: string;
	readonly panes: readonly Pane[];
}> {
	public override get message() {
		return [
			`rex ${this.action}: no pane "${this.target}" in this session (panes: ${describePanes(this.panes)}).`,
			" Pass a label, a block id, or an id ending from `list`.",
		].join("");
	}
}

export class AmbiguousPane extends Data.TaggedError("AmbiguousPane")<{
	readonly action: Targeted;
	readonly target: string;
	readonly panes: readonly Pane[];
}> {
	public override get message() {
		return [
			`rex ${this.action}: "${this.target}" names ${this.panes.length} panes (${describePanes(this.panes)}).`,
			" Pass a full block id.",
		].join("");
	}
}

/** Pi typing into, renaming, closing or reading the reply of its own pane would cut off or loop its session. */
export class OwnPane extends Data.TaggedError("OwnPane")<{
	readonly action: "send" | "rename" | "close" | "move" | "reply";
	readonly block: string;
}> {
	public override get message() {
		return [
			`rex ${this.action}: ${this.block} is this Pi's own pane;`,
			` ${this.action} reaches every pane but this one.`,
		].join("");
	}
}

/** `reply` found no Pi session in the pane: Pi has not reported one to Rex. */
export class NoSessionReported extends Data.TaggedError("NoSessionReported")<{
	readonly label: string;
	readonly block: string;
	/** The programs that did report a resume command, none for an empty pane. */
	readonly programs: readonly string[];
}> {
	public override get message() {
		const others = this.programs.length === 0 ? "" : ` (it reported: ${this.programs.join(", ")})`;

		return [
			`rex reply: "${this.label}" (${this.block}) has reported no Pi session to Rex${others}. Pi is not running `,
			"in it, it has no messages yet (Pi reports its session after the first message), or the pane runs ",
			"another program. Read its screen instead.",
		].join("");
	}
}

/** `reply` found several Pi sessions in the pane and cannot tell which one the agent in front uses. */
export class SeveralSessions extends Data.TaggedError("SeveralSessions")<{
	readonly label: string;
	readonly block: string;
	readonly sessions: readonly string[];
}> {
	public override get message() {
		return [
			`rex reply: "${this.label}" (${this.block}) reported ${this.sessions.length} Pi sessions `,
			`(${this.sessions.join(", ")}) and none is marked as the one to resume. Read its screen instead.`,
		].join("");
	}
}

/** No session file matches the session a pane reported, or several do. */
export class SessionNotFound extends Data.TaggedError("SessionNotFound")<{
	readonly session: string;
	readonly searched: readonly string[];
	readonly matches: readonly string[];
}> {
	public override get message() {
		if (this.matches.length > 1) {
			return [
				`rex reply: session ${this.session} matches ${this.matches.length} files (${this.matches.join(", ")}), `,
				"so it is not clear which one the pane uses.",
			].join("");
		}

		return [
			`rex reply: no file for session ${this.session} (searched: ${this.searched.join(", ")}). The Rex server may `,
			"run on another machine, where the session file lives; copy it with `rex cp` and read it.",
		].join("");
	}
}

/** A session file exists but cannot be read. */
export class SessionUnreadable extends Data.TaggedError("SessionUnreadable")<{
	readonly path: string;
	readonly reason: string;
	/** The system error code, such as ENOENT. */
	readonly code: string | undefined;
}> {
	public override get message() {
		return `rex reply: cannot read ${this.path}: ${this.reason}`;
	}
}

/** The session has no message from the agent yet. */
export class NoReplyYet extends Data.TaggedError("NoReplyYet")<{
	readonly label: string;
	readonly file: string;
}> {
	public override get message() {
		return `rex reply: the session of "${this.label}" (${this.file}) holds no reply from its agent yet.`;
	}
}

export class LabelTaken extends Data.TaggedError("LabelTaken")<{
	readonly label: string;
	readonly block: string;
}> {
	public override get message() {
		return [
			`rex open: label "${this.label}" already names ${this.block}, which this session opened.`,
			" Pick another label, or close that one first.",
		].join("");
	}
}

/** The terminal opened and is tracked, but its tab could not be named. */
export class TabNotNamed extends Data.TaggedError("TabNotNamed")<{
	readonly label: string;
	readonly block: string;
	readonly tab: string;
	readonly reason: string;
}> {
	public override get message() {
		return [
			`rex open: opened "${this.label}" (${this.block}), but could not name its tab "${this.tab}": ${this.reason}`,
			" Name it with rename and tab.",
		].join("");
	}
}

/** The terminal opened and is tracked, but its agent did not get idle in time to take the prompt. */
export class AgentNotReady extends Data.TaggedError("AgentNotReady")<{
	readonly label: string;
	readonly block: string;
	readonly seconds: number;
	readonly last: string;
}> {
	public override get message() {
		return [
			`rex open: opened "${this.label}" (${this.block}), but its agent did not report idle within ${this.seconds} s`,
			` (last: ${this.last}), so the prompt was not sent. The pane may not run an agent that reports status, or it`,
			" is still starting: read it, then send the prompt with send, or open again with a longer startTimeout.",
		].join("");
	}
}

/** The prompt was typed, but the agent reported no turn after it. */
export class PromptNotStarted extends Data.TaggedError("PromptNotStarted")<{
	readonly label: string;
	readonly block: string;
	readonly seconds: number;
	readonly last: string;
}> {
	public override get message() {
		return [
			`rex open: typed the prompt into "${this.label}" (${this.block}), but its agent reported no turn within `,
			`${this.seconds} s (last: ${this.last}), so it may not have started. Read the pane before sending again.`,
		].join("");
	}
}

/** `close` with `tab` refused because other panes would close too, or Pi's own pane. */
export class TabInUse extends Data.TaggedError("TabInUse")<{
	readonly label: string;
	readonly block: string;
	readonly reason: "others" | "own";
	readonly others: readonly string[];
}> {
	public override get message() {
		if (this.reason === "own") {
			return [
				`rex close: the tab of "${this.label}" (${this.block}) holds this Pi's own pane, so closing it would `,
				"end this session. Close the panes you opened one by one instead.",
			].join("");
		}

		return [
			`rex close: the tab of "${this.label}" (${this.block}) also holds ${this.others.length} other `,
			`pane${this.others.length === 1 ? "" : "s"} (${this.others.join(", ")}). Close them first, or pass `,
			"force: true to close the ",
			"whole tab.",
		].join("");
	}
}

/** `rex run` succeeded but printed no block id: a terminal may have opened. */
export class OpenUncertain extends Data.TaggedError("OpenUncertain")<{
	readonly label: string;
	readonly standardOutput: string;
}> {
	public override get message() {
		return [
			`rex open: rex run exited 0 but printed no block id (${this.standardOutput.trim().slice(0, 200) || "empty"}),`,
			` so a terminal labelled "${this.label}" may be open and untracked.`,
			" Check with `rex block ls` before opening again.",
		].join("");
	}
}
