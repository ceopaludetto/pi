import type { AgentState, Condition, Input, NonEmpty, Program, Request, WatchOptions } from "./types";
import type { RexParameters } from "~/configuration/parameters";

import { absurd } from "effect/Function";
import * as Result from "effect/Result";

import { InvalidRequest } from "~/configuration/errors";
import {
	DEFAULT_REPORT_LINES,
	DEFAULT_SCREEN_LINES,
	DEFAULT_START_TIMEOUT_MILLISECONDS,
	DEFAULT_WAIT_TIMEOUT_MILLISECONDS,
	DEFAULT_WATCH_TIMEOUT_MILLISECONDS,
	SETTLED_STATES,
} from "~/configuration/settings";

/** The parameters each action reads; any other one set is a mistake worth reporting. */
const FIELDS: { readonly [Action in RexParameters["action"]]: readonly (keyof RexParameters)[] } = {
	open: [
		"action",
		"command",
		"cwd",
		"label",
		"placement",
		"focus",
		"tab",
		"anchor",
		"prompt",
		"startTimeout",
		"watch",
		"lines",
		"timeout",
	],
	read: ["action", "block", "lines"],
	send: ["action", "block", "text", "keys", "wait", "states", "timeout"],
	wait: ["action", "block", "pattern", "regex", "port", "states", "timeout"],
	status: ["action", "block"],
	reply: ["action", "block"],
	list: ["action"],
	rename: ["action", "block", "label", "tab"],
	focus: ["action", "block"],
	close: ["action", "block", "tab", "force"],
	watch: ["action", "block", "blocks", "lines", "timeout"],
	move: ["action", "block", "anchor", "placement"],
	sleep: ["action", "label", "text", "timeout"],
};

/** Characters a literal pattern escapes to match itself in a RegExp. */
const ESCAPE_PATTERN = /[.*+?^${}()|[\]\\]/g;

/** Multiline, so ^ and $ anchor at the screen's line ends. */
const SCREEN_FLAGS = "m";

/**
 * A leading inline flag group, `(?i)` as PCRE and Python write it, which JavaScript rejects; models write it often.
 * Its flags join SCREEN_FLAGS.
 */
const INLINE_FLAGS_PATTERN = /^\(\?([ims]+)\)/;

function unusedFields(parameters: RexParameters): string[] {
	const readFields: readonly string[] = FIELDS[parameters.action];

	return Object.keys(parameters).filter((key) => !readFields.includes(key));
}

function readsOf(action: RexParameters["action"]): string {
	return FIELDS[action].slice(1).join(", ") || "nothing else";
}

type Field = string | number | boolean | WatchOptions | undefined;

/** The entries of `fields` that are set, so an unset parameter leaves no key in the request. */
function present<Fields extends Readonly<Record<string, Field>>>(fields: Fields): Fields {
	return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Fields;
}

/** The tab parameter is a name for open and rename, and a flag for close. */
function isFlag(tab: string | boolean | undefined): tab is boolean {
	return tab === true || tab === false;
}

function startTimeoutMilliseconds(parameters: RexParameters): number | undefined {
	if (parameters.prompt === undefined)
		return undefined;

	return parameters.startTimeout === undefined
		? DEFAULT_START_TIMEOUT_MILLISECONDS
		: parameters.startTimeout * 1000;
}

function watchOptions(parameters: RexParameters): WatchOptions {
	return {
		lines: parameters.lines ?? DEFAULT_REPORT_LINES,
		timeoutMilliseconds: timeoutMilliseconds(parameters, DEFAULT_WATCH_TIMEOUT_MILLISECONDS),
	};
}

function nonEmpty<Item>(items: readonly Item[] | undefined): NonEmpty<Item> | undefined {
	const [head, ...tail] = items ?? [];

	return head === undefined ? undefined : [head, ...tail];
}

function timeoutMilliseconds(
	parameters: RexParameters,
	fallbackMilliseconds: number = DEFAULT_WAIT_TIMEOUT_MILLISECONDS,
): number {
	return parameters.timeout === undefined ? fallbackMilliseconds : parameters.timeout * 1000;
}

/** The label `open` uses when none is given: the command's first word, or "shell". */
export function defaultLabel(program: Program): string {
	return program.kind === "Shell" ? "shell" : (program.command.trim().split(/\s+/)[0] ?? "command").slice(0, 60);
}

/** `source` as a screen RegExp, with a leading `(?ims)` group read as flags. */
export function screenRegularExpression(source: string): RegExp {
	const inline = INLINE_FLAGS_PATTERN.exec(source);

	if (inline === null)
		return new RegExp(source, SCREEN_FLAGS);

	const flags = (inline[1] ?? "").split("").filter((flag) => !SCREEN_FLAGS.includes(flag)).join("");

	return new RegExp(source.slice(inline[0].length), flags + SCREEN_FLAGS);
}

function conditionOf(
	pattern: string | undefined,
	syntax: "Regex" | "Literal",
	states: NonEmpty<AgentState> | undefined,
): Result.Result<Condition, string> {
	if (states !== undefined)
		return Result.succeed({ kind: "State", states });

	if (pattern === undefined)
		return Result.succeed({ kind: "Exit" });

	return Result.try({
		try: (): Condition => ({
			kind: "Output",
			pattern: syntax === "Regex"
				? screenRegularExpression(pattern)
				: new RegExp(pattern.replace(ESCAPE_PATTERN, "\\$&"), SCREEN_FLAGS),
		}),
		catch: (cause) => `pattern is not a valid regular expression: ${String(cause)}`,
	});
}

/**
 * The request `parameters` describe. `cwd` is the session's directory, the default for `open`.
 * Fails on a parameter the action does not read, and on a missing `block` (read, send, close) or input (send).
 */
export function parseRequest(parameters: RexParameters, cwd: string): Result.Result<Request, InvalidRequest> {
	const { action } = parameters;
	const extra = unusedFields(parameters);

	if (extra.length > 0) {
		const reason = `${extra.join(", ")} not used by ${action}; it reads ${readsOf(action)}.`;

		return Result.fail(new InvalidRequest({ action, reason }));
	}

	return parseAction(parameters, cwd);
}

function parseAction(parameters: RexParameters, cwd: string): Result.Result<Request, InvalidRequest> {
	const { action, block } = parameters;
	const invalid = (reason: string) => Result.fail(new InvalidRequest({ action, reason }));
	const succeed = (request: Request) => Result.succeed(request);
	const needBlock = () => invalid("block is required: the label given at open, or a block id.");

	switch (action) {
		case "open": {
			const placement = parameters.placement ?? "tab";

			if (isFlag(parameters.tab))
				return invalid("tab is the name of the new tab, as text.");

			if (parameters.tab !== undefined && placement !== "tab")
				return invalid("tab applies only with placement: tab.");

			if (parameters.anchor !== undefined && placement !== "right" && placement !== "below")
				return invalid("anchor applies only with placement: right or below.");

			if (parameters.startTimeout !== undefined && parameters.prompt === undefined)
				return invalid("startTimeout applies only with prompt.");

			if (parameters.watch !== true && (parameters.lines !== undefined || parameters.timeout !== undefined))
				return invalid("lines and timeout apply only with watch: true.");

			const program: Program = parameters.command === undefined
				? { kind: "Shell" }
				: { kind: "Command", command: parameters.command };

			return succeed({
				kind: "Open",
				program,
				cwd: parameters.cwd ?? cwd,
				label: parameters.label ?? defaultLabel(program),
				placement,
				focus: parameters.focus ?? false,
				...present({
					tab: isFlag(parameters.tab) ? undefined : parameters.tab,
					anchor: parameters.anchor,
					prompt: parameters.prompt,
					startTimeoutMilliseconds: startTimeoutMilliseconds(parameters),
					watch: parameters.watch === true ? watchOptions(parameters) : undefined,
				}),
			});
		}

		case "read":
			return block === undefined
				? needBlock()
				: succeed({ kind: "Read", target: block, lines: parameters.lines ?? DEFAULT_SCREEN_LINES });

		case "send": {
			if (block === undefined)
				return needBlock();

			const keys = nonEmpty(parameters.keys);
			const text: readonly Input[] = parameters.text === undefined ? [] : [{ kind: "Text", text: parameters.text }];
			const inputs = nonEmpty([...text, ...(keys === undefined ? [] : [{ kind: "Keys", keys } as const])]);

			if (inputs === undefined)
				return invalid("set text, keys, or both.");

			if (parameters.wait !== true && (parameters.states !== undefined || parameters.timeout !== undefined))
				return invalid("states and timeout apply only with wait: true.");

			const settle = parameters.wait === true
				? {
						states: nonEmpty(parameters.states) ?? SETTLED_STATES,
						timeoutMilliseconds: timeoutMilliseconds(parameters),
					}
				: undefined;

			return succeed({ kind: "Send", target: block, inputs, settle });
		}

		case "wait": {
			if (block === undefined)
				return needBlock();

			const states = nonEmpty(parameters.states);
			const conditionsSet = [parameters.pattern, parameters.port, states].filter((entry) => entry !== undefined);

			if (conditionsSet.length > 1)
				return invalid("set one of pattern, port or states.");

			if (parameters.regex !== undefined && parameters.pattern === undefined)
				return invalid("regex applies only with pattern.");

			const condition: Result.Result<Condition, string> = parameters.port === undefined
				? conditionOf(parameters.pattern, parameters.regex === true ? "Regex" : "Literal", states)
				: Result.succeed({ kind: "Port", port: parameters.port });

			return Result.isFailure(condition)
				? invalid(condition.failure)
				: succeed({
						kind: "Wait",
						target: block,
						condition: condition.success,
						timeoutMilliseconds: timeoutMilliseconds(parameters),
					});
		}

		case "status":
			return block === undefined ? needBlock() : succeed({ kind: "Status", target: block });

		case "reply":
			return block === undefined ? needBlock() : succeed({ kind: "Reply", target: block });

		case "list":
			return succeed({ kind: "List" });

		case "rename":
			if (block === undefined)
				return needBlock();

			if (isFlag(parameters.tab))
				return invalid("tab is the new name of the tab, as text.");

			return parameters.label === undefined && parameters.tab === undefined
				? invalid("label or tab is required: the new name of the pane or of its tab.")
				: succeed({
						kind: "Rename",
						target: block,
						...present({ label: parameters.label, tab: isFlag(parameters.tab) ? undefined : parameters.tab }),
					});

		case "focus":
			return block === undefined ? needBlock() : succeed({ kind: "Focus", target: block });

		case "close": {
			if (block === undefined)
				return needBlock();

			if (parameters.tab !== undefined && !isFlag(parameters.tab))
				return invalid("tab must be true to close the tab; name a tab with open or rename.");

			if (parameters.force !== undefined && parameters.tab !== true)
				return invalid("force applies only with tab: true.");

			return succeed({
				kind: "Close",
				target: block,
				...present({
					tab: parameters.tab === true ? true : undefined,
					force: parameters.force === true ? true : undefined,
				}),
			});
		}

		case "move": {
			if (block === undefined)
				return needBlock();

			if (parameters.anchor === undefined)
				return invalid("anchor is required: the pane to move next to.");

			const placement = parameters.placement ?? "right";

			if (placement !== "right" && placement !== "below")
				return invalid("placement must be right or below.");

			return block === parameters.anchor
				? invalid("block and anchor name the same pane.")
				: succeed({ kind: "Move", target: block, anchor: parameters.anchor, placement });
		}

		case "watch": {
			const targets = nonEmpty(parameters.blocks);

			if (block !== undefined && targets !== undefined)
				return invalid("set one of block or blocks.");

			const watched = targets ?? (block === undefined ? undefined : ([block] as const));

			return watched === undefined
				? invalid("block or blocks is required: the labels given at open, or block ids.")
				: succeed({
						kind: "Watch",
						targets: watched,
						lines: parameters.lines ?? DEFAULT_REPORT_LINES,
						timeoutMilliseconds: timeoutMilliseconds(parameters, DEFAULT_WATCH_TIMEOUT_MILLISECONDS),
					});
		}

		case "sleep":
			return parameters.timeout === undefined
				? invalid("timeout is required: the seconds to sleep.")
				: succeed({
						kind: "Sleep",
						label: parameters.label,
						milliseconds: parameters.timeout * 1000,
						note: parameters.text,
					});

		default:
			return absurd(action);
	}
}
