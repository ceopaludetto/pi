import { rexParameters } from "./parameters";
import { defineSpecification } from "~/utilities/manifest";

export const specification = defineSpecification({
	name: "rex",
	events: {},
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
				"stalled, its last screen lines arrive as a rex-watch message. Use bash for commands whose output you ",
				"only need once.",
			].join(""),
			promptSnippet: [
				"Open, read, type into, wait on, watch, move, rename, focus and close Rex tabs and panes; start and ",
				"drive other agents (pi) in them.",
			].join(""),
			promptGuidelines: [
				[
					"Use rex wait with port to wait for a server to start, not pattern; use pattern only for programs ",
					"that never listen on a port.",
				].join(""),
				"Use rex wait or rex send with wait: true instead of sleep loops in bash.",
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
				"Do not poll panes that rex watch is watching; each result arrives as a rex-watch message.",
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
