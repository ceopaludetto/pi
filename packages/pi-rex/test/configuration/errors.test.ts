import { assert, describe, it } from "@effect/vitest";

import {
	AgentNotReady,
	AmbiguousPane,
	InvalidRequest,
	LabelTaken,
	NoSuchPane,
	NotInRex,
	OpenUncertain,
	OwnPane,
	PromptNotStarted,
	PromptStalled,
	RexFailed,
	TabInUse,
	TabNotNamed,
	UnexpectedOutput,
	WaitTimedOut,
} from "~/configuration/errors";

const panes = [
	{ block: "block:aaaa", label: "logs", window: undefined, isTerminal: true },
	{ block: "block:bbbb", label: "", window: undefined, isTerminal: true },
];

describe("error messages", () => {
	it("say what failed and what to do next", () => {
		assert.strictEqual(
			new InvalidRequest({ action: "send", reason: "set text, keys, or both." }).message,
			"rex send: set text, keys, or both.",
		);

		assert.strictEqual(
			new RexFailed({ commandArguments: ["focus", "x"], code: 3, standardError: "gone\n", killed: false }).message,
			"rex focus x exited 3: gone",
		);

		assert.strictEqual(
			new RexFailed({ commandArguments: ["capture"], code: 0, standardError: "", killed: true }).message,
			"rex capture stopped after 15 s or by an abort: (no stderr)",
		);

		assert.include(new NotInRex({ action: "list" }).message, "REX_BLOCK is unset");

		assert.include(
			new UnexpectedOutput({ commandArguments: ["block", "ls"], reason: "x".repeat(400) }).message,
			`(${"x".repeat(300)}). Check \`rex version\``,
		);

		assert.strictEqual(
			new OwnPane({ action: "close", block: "block:pi" }).message,
			"rex close: block:pi is this Pi's own pane; close reaches every pane but this one.",
		);

		assert.include(
			new LabelTaken({ label: "dev", block: "block:b" }).message,
			"label \"dev\" already names block:b",
		);
	});

	it("list the session's panes when a target is missing or ambiguous", () => {
		assert.include(
			new NoSuchPane({ action: "read", target: "x", panes }).message,
			"(panes: logs block:aaaa, (no label) block:bbbb)",
		);

		assert.include(new NoSuchPane({ action: "read", target: "x", panes: [] }).message, "(panes: none)");

		assert.strictEqual(
			new AmbiguousPane({ action: "close", target: "a", panes }).message,
			"rex close: \"a\" names 2 panes (logs block:aaaa, (no label) block:bbbb). Pass a full block id.",
		);
	});

	it("explain an agent that took no prompt and a tab that cannot close", () => {
		assert.strictEqual(
			new AgentNotReady({ label: "A1", block: "block:a", seconds: 120, last: "no status reported" }).message,
			[
				"rex open: opened \"A1\" (block:a), but its agent did not report idle within 120 s",
				" (last: no status reported), so the prompt was not sent. The pane may not run an agent that reports",
				" status, or it is still starting: read it, then send the prompt with send, or open again with a longer",
				" startTimeout.",
			].join(""),
		);

		assert.include(
			new PromptNotStarted({ label: "A1", block: "block:a", seconds: 10, last: "pi idle" }).message,
			"typed the prompt into \"A1\" (block:a), but its agent reported no turn within 10 s (last: pi idle)",
		);

		assert.strictEqual(
			new TabInUse({ label: "A1", block: "block:a", reason: "others", others: ["A2", "A3"] }).message,
			[
				"rex close: the tab of \"A1\" (block:a) also holds 2 other panes (A2, A3).",
				" Close them first, or pass force: true to close the whole tab.",
			].join(""),
		);

		assert.include(
			new TabInUse({ label: "A2", block: "block:b", reason: "others", others: ["A1"] }).message,
			"also holds 1 other pane (A1)",
		);

		assert.include(
			new TabInUse({ label: "A1", block: "block:a", reason: "own", others: [] }).message,
			"holds this Pi's own pane",
		);
	});

	it("explain a wait that timed out, a prompt that stalled and a terminal that may be open", () => {
		assert.strictEqual(
			new WaitTimedOut({ action: "wait", label: "dev", awaited: "state done", seconds: 5, last: "pi working" }).message,
			[
				"rex wait: \"dev\" did not reach state done within 5 s (last: pi working).",
				" Nothing was stopped; wait again with a longer timeout, or read it.",
			].join(""),
		);

		assert.include(
			new PromptStalled({ label: "agent", seconds: 10, last: "no status reported" }).message,
			"rex send: \"agent\" reported no new status within 10 s of the input",
		);

		assert.include(new OpenUncertain({ label: "dev", standardOutput: "  " }).message, "(empty)");

		assert.strictEqual(
			new TabNotNamed({ label: "A1", block: "block:a", tab: "Wave 1", reason: "rex window rename exited 3." }).message,
			[
				"rex open: opened \"A1\" (block:a), but could not name its tab \"Wave 1\": rex window rename exited 3.",
				" Name it with rename and tab.",
			].join(""),
		);
	});
});
