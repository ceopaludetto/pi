import type { AgentState, Condition, Input, NonEmpty, Program, Request } from "./types";
import type { RexParameters } from "~/configuration/parameters";

import { absurd } from "effect/Function";
import * as Result from "effect/Result";

import { InvalidRequest } from "~/configuration/errors";
import {
	DEFAULT_REPORT_LINES,
	DEFAULT_SCREEN_LINES,
	DEFAULT_WAIT_TIMEOUT_MILLISECONDS,
	DEFAULT_WATCH_TIMEOUT_MILLISECONDS,
	SETTLED_STATES,
} from "~/configuration/settings";

/** The parameters each action reads; any other one set is a mistake worth reporting. */
const FIELDS: { readonly [Action in RexParameters["action"]]: readonly (keyof RexParameters)[] } = {
	open: ["action", "command", "cwd", "label", "placement", "focus", "tab", "anchor"],
	read: ["action", "block", "lines"],
	send: ["action", "block", "text", "keys", "wait", "states", "timeout"],
	wait: ["action", "block", "pattern", "regex", "port", "states", "timeout"],
	status: ["action", "block"],
	list: ["action"],
	rename: ["action", "block", "label", "tab"],
	focus: ["action", "block"],
	close: ["action", "block"],
	watch: ["action", "block", "lines", "timeout"],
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

/** The entries of `fields` that are set, so an unset parameter leaves no key in the request. */
function present(fields: Readonly<Record<string, string | undefined>>): Record<string, string> {
	const set = Object.entries(fields).filter((entry): entry is [string, string] => entry[1] !== undefined);

	return Object.fromEntries(set);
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

			if (parameters.tab !== undefined && placement !== "tab")
				return invalid("tab applies only with placement: tab.");

			if (parameters.anchor !== undefined && placement !== "right" && placement !== "below")
				return invalid("anchor applies only with placement: right or below.");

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
				...present({ tab: parameters.tab, anchor: parameters.anchor }),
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

		case "list":
			return succeed({ kind: "List" });

		case "rename":
			if (block === undefined)
				return needBlock();

			return parameters.label === undefined && parameters.tab === undefined
				? invalid("label or tab is required: the new name of the pane or of its tab.")
				: succeed({ kind: "Rename", target: block, ...present({ label: parameters.label, tab: parameters.tab }) });

		case "focus":
			return block === undefined ? needBlock() : succeed({ kind: "Focus", target: block });

		case "close":
			return block === undefined ? needBlock() : succeed({ kind: "Close", target: block });

		case "watch":
			return block === undefined
				? needBlock()
				: succeed({
						kind: "Watch",
						target: block,
						lines: parameters.lines ?? DEFAULT_REPORT_LINES,
						timeoutMilliseconds: timeoutMilliseconds(parameters, DEFAULT_WATCH_TIMEOUT_MILLISECONDS),
					});

		default:
			return absurd(action);
	}
}
