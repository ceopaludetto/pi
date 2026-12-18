import type { RexParameters } from "~/configuration/parameters";
import type { Request } from "~/utilities/types";

import { assert, describe, it } from "@effect/vitest";
import * as Result from "effect/Result";

import { DEFAULT_SCREEN_LINES, DEFAULT_WAIT_TIMEOUT_MILLISECONDS, SETTLED_STATES } from "~/configuration/settings";
import { parseRequest } from "~/utilities/request";

const parse = (parameters: RexParameters) => parseRequest(parameters, "/repo");

function parsed(parameters: RexParameters): Request {
	const result = parse(parameters);

	if (Result.isFailure(result))
		throw new Error(result.failure.message);

	return result.success;
}

function reason(parameters: RexParameters): string {
	const result = parse(parameters);

	if (Result.isSuccess(result))
		throw new Error(`parsed: ${JSON.stringify(result.success)}`);

	return result.failure.message;
}

describe("parseRequest", () => {
	it("opens a background tab with a shell in the session's directory by default", () => {
		assert.deepStrictEqual(parsed({ action: "open" }), {
			kind: "Open",
			program: { kind: "Shell" },
			cwd: "/repo",
			label: "shell",
			placement: "tab",
			focus: false,
		});
	});

	it("labels a command by its first word", () => {
		const request = parsed({ action: "open", command: "  pnpm dev --port 3000" });

		assert.strictEqual(request.kind === "Open" ? request.label : undefined, "pnpm");
	});

	it("sends text before keys", () => {
		assert.deepStrictEqual(parsed({ action: "send", block: "dev", text: "rs", keys: ["enter"] }), {
			kind: "Send",
			target: "dev",
			inputs: [{ kind: "Text", text: "rs" }, { kind: "Keys", keys: ["enter"] }],
			settle: undefined,
		});
	});

	it("reads the default line count", () => {
		assert.deepStrictEqual(parsed({ action: "read", block: "dev" }), {
			kind: "Read",
			target: "dev",
			lines: DEFAULT_SCREEN_LINES,
		});
	});

	it("rejects a parameter the action does not read, naming the ones it does", () => {
		assert.strictEqual(
			reason({ action: "close", block: "dev", text: "x" }),
			"rex close: text not used by close; it reads block, tab, force.",
		);
	});

	it("requires a block for read, send and close", () => {
		for (const action of ["read", "send", "close"] as const)
			assert.include(reason({ action }), "block is required");
	});

	it("requires text or keys for send", () => {
		assert.strictEqual(reason({ action: "send", block: "dev" }), "rex send: set text, keys, or both.");
	});
});

describe("parseRequest: wait, send with wait, watch and the herdr-parity actions", () => {
	it("waits for exit by default, with a 600 s timeout", () => {
		assert.deepStrictEqual(parsed({ action: "wait", block: "dev" }), {
			kind: "Wait",
			target: "dev",
			condition: { kind: "Exit" },
			timeoutMilliseconds: DEFAULT_WAIT_TIMEOUT_MILLISECONDS,
		});
	});

	it("matches a literal pattern as text, a regex pattern as a regex", () => {
		const literal = parsed({ action: "wait", block: "dev", pattern: "ready (1.2s)" });
		const regex = parsed({ action: "wait", block: "dev", pattern: "^ready", regex: true, timeout: 5 });

		if (literal.kind !== "Wait" || literal.condition.kind !== "Output")
			throw new Error("not an output wait");

		if (regex.kind !== "Wait" || regex.condition.kind !== "Output")
			throw new Error("not an output wait");

		assert.isTrue(literal.condition.pattern.test("x ready (1.2s) y"));
		assert.isFalse(literal.condition.pattern.test("ready (1s2s)"));
		assert.isTrue(regex.condition.pattern.test("log\nready now"));
		assert.strictEqual(regex.timeoutMilliseconds, 5000);
	});

	it("reads a leading (?i) group as a flag, as models write it", () => {
		const request = parsed({ action: "wait", block: "dev", pattern: "(?i)(ready|listening)", regex: true });

		if (request.kind !== "Wait" || request.condition.kind !== "Output")
			throw new Error("not an output wait");

		assert.isTrue(request.condition.pattern.test("Server READY"));
		assert.strictEqual(request.condition.pattern.flags, "im");
	});

	it("reads port as a number or any, alone", () => {
		const request = parsed({ action: "wait", block: "dev", port: 4321 });

		assert.deepStrictEqual(request.kind === "Wait" && request.condition, { kind: "Port", port: 4321 });

		const any = parsed({ action: "wait", block: "dev", port: "any" });

		assert.deepStrictEqual(any.kind === "Wait" && any.condition, { kind: "Port", port: "any" });

		assert.include(
			reason({ action: "wait", block: "dev", port: 4321, pattern: "ready" }),
			"set one of pattern, port or states",
		);
	});

	it("rejects conflicting or malformed wait conditions", () => {
		assert.include(
			reason({ action: "wait", block: "a", pattern: "x", states: ["idle"] }),
			"set one of pattern, port or states",
		);

		assert.include(reason({ action: "wait", block: "a", regex: true }), "only with pattern");

		assert.include(
			reason({ action: "wait", block: "a", pattern: "(", regex: true }),
			"not a valid regular expression",
		);
	});

	it("settles a send with wait on the settled states by default; refuses states without wait", () => {
		const request = parsed({ action: "send", block: "agent", text: "go", keys: ["enter"], wait: true });

		assert.deepStrictEqual(request.kind === "Send" ? request.settle : undefined, {
			states: SETTLED_STATES,
			timeoutMilliseconds: DEFAULT_WAIT_TIMEOUT_MILLISECONDS,
		});

		assert.include(reason({ action: "send", block: "agent", text: "go", states: ["done"] }), "only with wait");
	});

	it("watches with the lines of a report and the total time, by default 18 lines and 50 minutes", () => {
		assert.deepStrictEqual(parsed({ action: "watch", block: "agent" }), {
			kind: "Watch",
			targets: ["agent"],
			lines: 18,
			timeoutMilliseconds: 3_000_000,
		});

		assert.deepStrictEqual(parsed({ action: "watch", block: "agent", lines: 40, timeout: 120 }), {
			kind: "Watch",
			targets: ["agent"],
			lines: 40,
			timeoutMilliseconds: 120_000,
		});

		assert.include(reason({ action: "watch" }), "block or blocks is required");

		assert.strictEqual(
			reason({ action: "watch", block: "agent", states: ["done"] }),
			"rex watch: states not used by watch; it reads block, blocks, lines, timeout.",
		);
	});

	it("names the new tab and splits beside an anchor, and rejects them with other placements", () => {
		assert.deepStrictEqual(parsed({ action: "open", placement: "tab", tab: "Wave 1", label: "A1" }), {
			kind: "Open",
			program: { kind: "Shell" },
			cwd: "/repo",
			label: "A1",
			placement: "tab",
			focus: false,
			tab: "Wave 1",
		});

		assert.deepStrictEqual(parsed({ action: "open", tab: "Wave 1" }), {
			kind: "Open",
			program: { kind: "Shell" },
			cwd: "/repo",
			label: "shell",
			placement: "tab",
			focus: false,
			tab: "Wave 1",
		});

		assert.deepStrictEqual(parsed({ action: "open", placement: "below", anchor: "A1", label: "A2" }), {
			kind: "Open",
			program: { kind: "Shell" },
			cwd: "/repo",
			label: "A2",
			placement: "below",
			focus: false,
			anchor: "A1",
		});

		for (const placement of ["right", "below", "float"] as const) {
			assert.strictEqual(
				reason({ action: "open", placement, tab: "T" }),
				"rex open: tab applies only with placement: tab.",
			);
		}

		for (const placement of ["tab", "float"] as const) {
			assert.strictEqual(
				reason({ action: "open", placement, anchor: "A1" }),
				"rex open: anchor applies only with placement: right or below.",
			);
		}

		assert.include(reason({ action: "open", anchor: "A1" }), "anchor applies only");
		assert.include(reason({ action: "read", block: "a", tab: "T" }), "tab not used by read");
	});

	it("renames the pane, its tab or both, and needs one of them", () => {
		assert.deepStrictEqual(parsed({ action: "rename", block: "a", tab: "Wave 1" }), {
			kind: "Rename",
			target: "a",
			tab: "Wave 1",
		});

		assert.deepStrictEqual(parsed({ action: "rename", block: "a", label: "b", tab: "T" }), {
			kind: "Rename",
			target: "a",
			label: "b",
			tab: "T",
		});

		assert.strictEqual(
			reason({ action: "rename", block: "a" }),
			"rex rename: label or tab is required: the new name of the pane or of its tab.",
		);
	});

	it("watches several panes, from block or blocks but not both", () => {
		assert.deepStrictEqual(parsed({ action: "watch", blocks: ["A1", "A2"], lines: 5 }), {
			kind: "Watch",
			targets: ["A1", "A2"],
			lines: 5,
			timeoutMilliseconds: 3_000_000,
		});

		assert.strictEqual(
			reason({ action: "watch", block: "A1", blocks: ["A2"] }),
			"rex watch: set one of block or blocks.",
		);
	});

	it("moves a pane next to another, right by default, and needs the anchor", () => {
		assert.deepStrictEqual(parsed({ action: "move", block: "A2", anchor: "A1" }), {
			kind: "Move",
			target: "A2",
			anchor: "A1",
			placement: "right",
		});

		assert.deepStrictEqual(parsed({ action: "move", block: "A2", anchor: "A1", placement: "below" }), {
			kind: "Move",
			target: "A2",
			anchor: "A1",
			placement: "below",
		});

		assert.include(reason({ action: "move", block: "A2" }), "anchor is required");
		assert.include(reason({ action: "move", anchor: "A1" }), "block is required");

		assert.strictEqual(
			reason({ action: "move", block: "A2", anchor: "A1", placement: "tab" }),
			"rex move: placement must be right or below.",
		);

		assert.strictEqual(
			reason({ action: "move", block: "A1", anchor: "A1" }),
			"rex move: block and anchor name the same pane.",
		);

		assert.include(reason({ action: "move", block: "A2", anchor: "A1", focus: true }), "focus not used by move");
	});

	it("closes a tab with tab: true, and force only with it", () => {
		assert.deepStrictEqual(parsed({ action: "close", block: "A1", tab: true }), {
			kind: "Close",
			target: "A1",
			tab: true,
		});

		assert.deepStrictEqual(parsed({ action: "close", block: "A1", tab: true, force: true }), {
			kind: "Close",
			target: "A1",
			tab: true,
			force: true,
		});

		assert.deepStrictEqual(parsed({ action: "close", block: "A1", tab: false }), { kind: "Close", target: "A1" });
		assert.include(reason({ action: "close", block: "A1", force: true }), "force applies only with tab: true");
		assert.include(reason({ action: "close", block: "A1", tab: "Wave" }), "tab must be true");
	});

	it("starts an agent with a prompt and watches it, with their own timings", () => {
		assert.deepStrictEqual(parsed({ action: "open", command: "pi", label: "A1", prompt: "Go" }), {
			kind: "Open",
			program: { kind: "Command", command: "pi" },
			cwd: "/repo",
			label: "A1",
			placement: "tab",
			focus: false,
			prompt: "Go",
			startTimeoutMilliseconds: 120_000,
		});

		assert.deepStrictEqual(
			parsed({
				action: "open",
				command: "pi",
				label: "A1",
				prompt: "Go",
				startTimeout: 30,
				watch: true,
				lines: 40,
				timeout: 900,
			}),
			{
				kind: "Open",
				program: { kind: "Command", command: "pi" },
				cwd: "/repo",
				label: "A1",
				placement: "tab",
				focus: false,
				prompt: "Go",
				startTimeoutMilliseconds: 30_000,
				watch: { lines: 40, timeoutMilliseconds: 900_000 },
			},
		);

		assert.deepStrictEqual(parsed({ action: "open", command: "pi", label: "A1", watch: true }), {
			kind: "Open",
			program: { kind: "Command", command: "pi" },
			cwd: "/repo",
			label: "A1",
			placement: "tab",
			focus: false,
			watch: { lines: 18, timeoutMilliseconds: 3_000_000 },
		});

		assert.strictEqual(
			reason({ action: "open", startTimeout: 30 }),
			"rex open: startTimeout applies only with prompt.",
		);

		assert.strictEqual(
			reason({ action: "open", lines: 30 }),
			"rex open: lines and timeout apply only with watch: true.",
		);

		assert.include(reason({ action: "open", tab: true }), "tab is the name of the new tab");
	});

	it("parses rename, focus, status and list", () => {
		assert.deepStrictEqual(parsed({ action: "rename", block: "a", label: "b" }), {
			kind: "Rename",
			target: "a",
			label: "b",
		});

		assert.deepStrictEqual(parsed({ action: "focus", block: "a" }), { kind: "Focus", target: "a" });
		assert.deepStrictEqual(parsed({ action: "status", block: "a" }), { kind: "Status", target: "a" });
		assert.deepStrictEqual(parsed({ action: "list" }), { kind: "List" });
		assert.deepStrictEqual(parsed({ action: "reply", block: "a" }), { kind: "Reply", target: "a" });
		assert.include(reason({ action: "reply" }), "block is required");
		assert.include(reason({ action: "reply", block: "a", lines: 5 }), "lines not used by reply");
		assert.include(reason({ action: "list", block: "a" }), "not used by list");
	});

	it("parses sleep: the seconds are required, the label and the note are optional", () => {
		assert.deepStrictEqual(parsed({ action: "sleep", timeout: 300, label: "ci", text: "Check CI." }), {
			kind: "Sleep",
			label: "ci",
			milliseconds: 300_000,
			note: "Check CI.",
		});

		assert.deepStrictEqual(parsed({ action: "sleep", timeout: 5 }), {
			kind: "Sleep",
			label: undefined,
			milliseconds: 5000,
			note: undefined,
		});

		assert.include(reason({ action: "sleep" }), "timeout is required");
		assert.include(reason({ action: "sleep", timeout: 5, block: "a" }), "block not used by sleep");
	});
});
