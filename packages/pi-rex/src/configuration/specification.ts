import { rexParameters } from "./parameters";
import { defineSpecification } from "~/utilities/manifest";

export const specification = defineSpecification({
	name: "rex",
	commands: {
		background: {
			description: "List watched Rex panes, or stop watching with /background cancel <block|all>",
			completions: ["cancel"],
		},
	},
	tools: {
		rex: {
			label: "Rex",
			description: [
				"Run work the user should see in Rex, the terminal Pi runs in: open a terminal in a new tab, a pane ",
				"beside this one, or a floating pane, read its screen, type into it, wait on it, rename, focus and ",
				"close it. Use it for long-running or interactive programs (dev servers, watchers, REPLs) and for ",
				"other agents: open `pi --model …` in a pane, send the task with wait: true, and read the settled ",
				"reply; never poll with sleep loops in bash. To start an agent in one call, pass prompt to open: it ",
				"waits for the agent to be idle, types the prompt and waits for the turn to start; add watch: true to ",
				"watch it right after. Name a new tab with tab, split next to any pane with anchor, move panes between ",
				"tabs with move, and close a tab with close and tab: true (it refuses a tab that holds other panes ",
				"unless force: true, and always the tab of this Pi). To supervise agents in the background, use ",
				"watch with block or blocks: it returns at once, and when a pane's agent is done, blocked, errored or ",
				"stalled, its last reply (its screen lines when there is none to read) arrives as a message. Watch also ",
				"reports a command when it ends, with its exit code: run waiting commands such as gh pr watch, gh run ",
				"watch or a long test run in a pane with open and watch: true instead of in bash. To look at something ",
				"later, use sleep instead of sleep in bash: it returns at once and a message wakes you. ",
				"Panes are narrow and their screens hold the agent's footer: to read what a Pi agent said last, such as ",
				"its final DONE or BLOCKED message, use reply, which returns the whole message from its session. List ",
				"shows the tab of each pane. Use bash for commands whose output you only need once.",
			].join(""),
			promptSnippet: [
				"Open, read, type into, wait on, watch, move, rename, focus and close Rex tabs and panes; read the last ",
				"reply of agents (pi) in them; start and drive them.",
			].join(""),
			promptGuidelines: [
				[
					"Use rex wait with port to wait for a server to start, not pattern; use pattern only for programs ",
					"that never listen on a port.",
				].join(""),
				"Use rex wait or rex send with wait: true instead of sleep loops in bash.",
				[
					"Run commands that wait, such as gh pr watch, gh run watch --exit-status or a long test run, with rex ",
					"open and watch: true instead of in bash; the exit code and the last screen lines arrive as a message. ",
					"Use rex sleep instead of sleep in bash to look at something later.",
				].join(""),
				[
					"Name a tab with rex open's tab (placement tab) or rex rename's tab, put more panes in it with ",
					"rex open's anchor (a pane of that tab, placement right or below), and regroup open panes with ",
					"rex move.",
				].join(""),
				[
					"Start an agent with rex open and prompt instead of waiting for it and sending the text yourself; ",
					"pass watch: true to supervise it right away.",
				].join(""),
				[
					"Use rex watch instead of rex wait or rex send with wait: true to supervise subagents, so the main ",
					"thread stays free; watch several panes at once with rex watch with blocks.",
				].join(""),
				"Do not poll panes that rex watch is watching; each result arrives as a message.",
				[
					"Use rex reply, not rex read, for what a pi agent in a pane said last, such as its final DONE or ",
					"BLOCKED message: it returns the whole message, not the cut screen with the agent's footer. Use ",
					"rex read for what is on the screen.",
				].join(""),
				[
					"Close a tab with rex close and tab: true after the panes in it are finished; do not pass force ",
					"for a tab whose panes still run work.",
				].join(""),
			],
			// Calls depend on each other (open, then wait on what it opened); in parallel, the wait would miss the pane.
			executionMode: "sequential",
			parameters: rexParameters,
		},
	},
});
