import type { Static } from "typebox";

import { Type } from "typebox";

import {
	AGENT_STATES,
	MAXIMUM_SCREEN_LINES,
	MAXIMUM_START_TIMEOUT_SECONDS,
	MAXIMUM_WAIT_SECONDS,
	REX_ACTIONS,
	REX_PLACEMENTS,
} from "./settings";

function stringEnumeration<const Values extends readonly string[]>(
	values: Values,
	options: { description?: string } = {},
) {
	return Type.Unsafe<Values[number]>({ type: "string", enum: [...values], ...options });
}

/**
 * One flat object, not a union of per-action objects: a tool's input schema must be a JSON object at the top level.
 * `parseRequest` turns it into a `Request`.
 */
export const rexParameters = Type.Object({
	action: stringEnumeration(REX_ACTIONS, {
		description:
			[
				"open: start a terminal (a shell, a command, or an agent such as `pi --model …`) in a new Rex tab, a ",
				"pane beside this one, or a floating pane; with prompt, wait for the agent to be idle and send it the ",
				"prompt, and with watch, watch it right after. read: print its screen. send: type text and/or press ",
				"keys; with wait, also wait for an agent to finish the turn. wait: block until the program exits, ",
				"listens on a TCP port (the way to wait for a server), output matches pattern, or an agent reaches ",
				"one of states. status: an agent's reported state and the foreground process. reply: the last message ",
				"of the Pi agent in a pane, in full, read from its session instead of the screen. list: every pane in ",
				"this session with its tab and state. rename: relabel a terminal (label) or the tab that holds it (tab). ",
				"focus: show a pane to the user. close: close it (or its whole tab, with tab: true). move: move a pane ",
				"next to another pane, in the same tab or another one. watch: return at once and report the pane later, ",
				"in a message: when its agent is done, blocked, errored or stalled, with the agent's last reply (its last ",
				"screen lines when it has no reply to read, and for a pane that is stalled or still running), or when ",
				"its program ends (a command such as gh pr watch or a test run), with the exit code and the last screen ",
				"lines. sleep: return at once and send a message after timeout seconds, without holding the turn; ",
				"use it instead of sleep in bash.",
			].join(""),
	}),
	command: Type.Optional(Type.String({
		minLength: 1,
		description: [
			"open: the shell command to run; the terminal stays open after it exits. Omit for an interactive ",
			"shell.",
		].join(""),
	})),
	cwd: Type.Optional(Type.String({
		minLength: 1,
		description: "open: working directory. Defaults to this session's.",
	})),
	label: Type.Optional(Type.String({
		minLength: 1,
		maxLength: 60,
		description:
			[
				"open, rename: the pane name, unique among the terminals you opened; later calls can pass it as `block`. ",
				"sleep: the name of the sleep, for /background.",
			].join(""),
	})),
	placement: Type.Optional(stringEnumeration(REX_PLACEMENTS, {
		description:
			[
				"open: a new tab (default), a pane split to the right of or below this one (or the pane in anchor), ",
				"or a floating pane over this tab (like the user's ctrl+- scratch terminal) for a short-lived look ",
				"the user should not lose their layout to. move: right (default) or below.",
			].join(""),
	})),
	tab: Type.Optional(Type.Union([Type.String({ minLength: 1, maxLength: 60 }), Type.Boolean()], {
		description: [
			"open with placement tab: the name of the new tab. rename: the new name of the tab that holds block ",
			"(label, tab or both). close: true closes the tab that holds block instead of the pane; it refuses when ",
			"the tab holds other panes unless force is true, and always when it holds this Pi's own pane.",
		].join(""),
	})),
	force: Type.Optional(Type.Boolean({
		description: "close with tab: true: close the tab even when it holds panes other than block. Default false.",
	})),
	prompt: Type.Optional(Type.String({
		minLength: 1,
		description: [
			"open: for a terminal that runs an agent (pi): after it opens, wait until the agent reports idle, ",
			"type this text and press enter, and wait until the agent starts working. Fails with a clear error if ",
			"the agent never gets idle or never starts; the terminal stays open.",
		].join(""),
	})),
	startTimeout: Type.Optional(Type.Integer({
		minimum: 1,
		maximum: MAXIMUM_START_TIMEOUT_SECONDS,
		description: [
			"open with prompt: seconds to wait for the agent to report idle before giving up. Default 120. ",
			"(timeout means the total watch time here, so the start has its own.)",
		].join(""),
	})),
	watch: Type.Optional(Type.Boolean({
		description: [
			"open: start watching the new pane right after it opens (and after prompt was accepted), as the watch ",
			"action does, with lines and timeout. Default false.",
		].join(""),
	})),
	anchor: Type.Optional(Type.String({
		minLength: 1,
		description: [
			"open with placement right or below: the pane to split, by label, block id, or id ending, instead of ",
			"this Pi's own pane; the new pane lands in the tab of that pane. move: the pane to move block next to ",
			"(required).",
		].join(""),
	})),
	focus: Type.Optional(Type.Boolean({
		description: "open: switch the user's view to the new terminal. Default false.",
	})),
	block: Type.Optional(Type.String({
		minLength: 1,
		description:
			[
				"read, send, wait, status, reply, rename, focus, close, watch, move: a pane in this session by label, ",
				"block id, or id ending (as `list` shows them). send, reply, rename, close and move reach every pane ",
				"but this Pi's own.",
			].join(""),
	})),
	blocks: Type.Optional(Type.Array(Type.String({ minLength: 1 }), {
		minItems: 1,
		description: [
			"watch: several panes, each watched on its own, instead of block (give one of them). Each result ",
			"arrives as its own message.",
		].join(""),
	})),
	text: Type.Optional(Type.String({
		minLength: 1,
		description: [
			"send: text typed as-is; add keys: [\"enter\"] to submit it. sleep: what to do on waking, repeated in the ",
			"message.",
		].join(""),
	})),
	keys: Type.Optional(Type.Array(Type.String({ minLength: 1 }), {
		minItems: 1,
		maxItems: 32,
		description: "send: keys pressed after the text, in Rex key syntax: enter, ctrl+c, escape, up, shift+tab.",
	})),
	lines: Type.Optional(Type.Integer({
		minimum: 1,
		maximum: MAXIMUM_SCREEN_LINES,
		description: [
			"read, watch, open with watch: how many of the last screen lines to return (watch: to report, when the ",
			"reply cannot be read). ",
			"Default 200 for read, 18 for watch.",
		].join(""),
	})),
	pattern: Type.Optional(Type.String({
		minLength: 1,
		description:
			[
				"wait: text to wait for on the screen (existing output counts), for programs that never listen on a ",
				"port, such as a watcher, a test run or a server in Docker. Leave out pattern, port and states to ",
				"wait for the program to exit.",
			].join(""),
	})),
	port: Type.Optional(Type.Union([Type.Integer({ minimum: 1, maximum: 65_535 }), Type.Literal("any")], {
		description:
			[
				"wait: a TCP port, or \"any\", that a program in the pane must listen on; read from Rex, not the ",
				"screen, so prefer it to pattern for a dev server. Listening means bound, not always done compiling. ",
				"Ends early if the program exits first. Returns every port the pane listens on.",
			].join(""),
	})),
	regex: Type.Optional(Type.Boolean({
		description: [
			"wait: read pattern as a JavaScript regular expression (a leading (?i) is read as the i flag). ",
			"Default false.",
		].join(""),
	})),
	states: Type.Optional(Type.Array(stringEnumeration(AGENT_STATES), {
		minItems: 1,
		description:
			[
				"wait, send with wait: the agent states that end the wait. Default for send: idle, done, blocked, ",
				"error (the turn settled).",
			].join(""),
	})),
	wait: Type.Optional(Type.Boolean({
		description:
			[
				"send: after the input, wait until the agent starts and then settles on one of states; returns its ",
				"state and screen. Default false.",
			].join(""),
	})),
	timeout: Type.Optional(Type.Integer({
		minimum: 1,
		maximum: MAXIMUM_WAIT_SECONDS,
		description: [
			"wait, send with wait: seconds to wait before giving up; nothing is stopped then. Default 600. watch, ",
			"open with watch: the total seconds to watch, before the pane is reported as still running. ",
			"Default 3000. sleep: the seconds to sleep (required).",
		].join(""),
	})),
});

export type RexParameters = Static<typeof rexParameters>;
