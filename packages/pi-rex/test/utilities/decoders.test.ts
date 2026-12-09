import { assert, describe, it } from "@effect/vitest";
import * as Result from "effect/Result";

import {
	openedBlock,
	openedWindow,
	panesOf,
	portsOf,
	processOf,
	resumeRecordsOf,
	statusOf,
	tabsOf,
	windowBlocksOf,
	windowOf,
} from "~/utilities/decoders";

describe("openedBlock", () => {
	it("takes the first block id rex run printed", () => {
		assert.strictEqual(openedBlock(`{"window_id":"window:w","block_ids":["block:b"],"revision":1}`), "block:b");
	});

	it("is undefined for output without one", () => {
		assert.isUndefined(openedBlock(`{"block_ids":[]}`));
		assert.isUndefined(openedBlock("not json"));
	});
});

describe("windowBlocksOf", () => {
	const view = JSON.stringify({
		windows: [
			{ window_id: "window:one", layers: [{ blocks: [{ block_id: "block:a" }] }] },
			{
				window_id: "window:two",
				layers: [{ blocks: [{ block_id: "block:b" }, { block_id: "block:c" }] }, { blocks: [{ block_id: "block:f" }] }],
			},
		],
	});

	it("lists every block of the window that holds a block, floating layers included", () => {
		assert.deepStrictEqual(windowBlocksOf(view, "block:c"), {
			window: "window:two",
			blocks: ["block:b", "block:c", "block:f"],
		});

		assert.deepStrictEqual(windowBlocksOf(view, "block:a"), { window: "window:one", blocks: ["block:a"] });
	});

	it("is undefined for a block in no window, or output that does not decode", () => {
		assert.isUndefined(windowBlocksOf(view, "block:gone"));
		assert.isUndefined(windowBlocksOf("not json", "block:a"));
	});
});

describe("tabsOf", () => {
	it("maps each window to its label, leaving out windows without one", () => {
		const view = JSON.stringify({
			windows: [
				{ window_id: "window:one", label: "Wave 1 · Supervisor", layers: [] },
				{ window_id: "window:two", layers: [] },
			],
		});

		assert.deepStrictEqual([...tabsOf(view)], [["window:one", "Wave 1 · Supervisor"]]);
	});

	it("is empty for output that does not decode", () => {
		assert.strictEqual(tabsOf("not json").size, 0);
	});
});

describe("resumeRecordsOf", () => {
	const output = JSON.stringify({
		records: [
			{
				owner: { pid: 7, name: "node" },
				program: "pi",
				cwd: "/private/tmp",
				chosen: true,
				trusted: true,
				command: ["pi", "--session", "rebuilt"],
				reported_command: ["pi", "--session", "reported"],
			},
			{ program: "claude", command: ["claude"] },
		],
	});

	it("decodes the records, preferring the command the program reported", () => {
		assert.deepStrictEqual(Result.getOrThrow(resumeRecordsOf(output)), [
			{ program: "pi", command: ["pi", "--session", "reported"], chosen: true, workingDirectory: "/private/tmp" },
			{ program: "claude", command: ["claude"], chosen: false, workingDirectory: undefined },
		]);
	});

	it("is empty with no records, a failure for output that does not decode", () => {
		assert.deepStrictEqual(Result.getOrThrow(resumeRecordsOf(`{"records":[]}`)), []);
		assert.isTrue(Result.isFailure(resumeRecordsOf("nope")));
	});
});

describe("openedWindow", () => {
	it("takes the window rex run printed for the new tab", () => {
		assert.strictEqual(openedWindow(`{"window_id":"window:w","block_ids":["block:b"],"revision":1}`), "window:w");
	});

	it("is undefined for output without one", () => {
		assert.isUndefined(openedWindow(`{"block_ids":["block:b"]}`));
		assert.isUndefined(openedWindow("not json"));
	});
});

describe("windowOf", () => {
	const view = JSON.stringify({
		active_window_id: "window:user",
		windows: [
			{ window_id: "window:user", layers: [{ kind: "tiled", blocks: [{ block_id: "block:user" }] }] },
			{
				window_id: "window:pi",
				layers: [
					{ kind: "tiled", blocks: [{ block_id: "block:other" }] },
					{ kind: "floating", blocks: [{ block_id: "block:pi" }] },
				],
			},
		],
	});

	it("finds the window holding a block, in any layer", () => {
		assert.strictEqual(windowOf(view, "block:pi"), "window:pi");
	});

	it("is undefined for a block in no window, or output that does not decode", () => {
		assert.isUndefined(windowOf(view, "block:gone"));
		assert.isUndefined(windowOf("not json", "block:pi"));
	});
});

const record = (state: string, at: string, extra: Record<string, string> = {}) => ({ state, updated_at: at, ...extra });
const output = (...records: readonly Record<string, string>[]) => JSON.stringify({ records });

describe("statusOf", () => {
	it("takes the newest record, reading an unknown state as idle", () => {
		const status = Result.getOrThrow(statusOf(output(
			record("working", "2026-01-01T00:00:01Z", { app: "pi", msg: "old" }),
			record("weird", "2026-01-01T00:00:02Z", { effective_app: "pi" }),
		)));

		assert.strictEqual(status?.state, "idle");
		assert.strictEqual(status?.app, "pi");
		assert.strictEqual(status?.updatedAt, Date.parse("2026-01-01T00:00:02Z"));
	});

	it("is undefined with no records, a failure for output that does not decode", () => {
		assert.isUndefined(Result.getOrThrow(statusOf(output())));
		assert.isTrue(Result.isFailure(statusOf("nope")));
	});
});

describe("panesOf and processOf", () => {
	it("decodes rex block ls, marking terminals", () => {
		const panes = Result.getOrThrow(panesOf(JSON.stringify({
			blocks: [
				{ block_id: "block:a", label: "dev", creator_name: "com.superlogical.terminal", window_id: "window:w" },
				{ block_id: "block:b" },
			],
		})));

		assert.deepStrictEqual(panes, [
			{ block: "block:a", label: "dev", window: "window:w", isTerminal: true },
			{ block: "block:b", label: "", window: undefined, isTerminal: false },
		]);
	});

	it("decodes a running and an exited program", () => {
		assert.deepStrictEqual(
			Result.getOrThrow(processOf(`{"last_exit":null,"foreground":{"name":"node","argv0":"pi"}}`)),
			{ foreground: "pi", exit: undefined },
		);

		assert.deepStrictEqual(
			Result.getOrThrow(processOf(`{"last_exit":{"exit_code":1,"error":"exit status 1"}}`)),
			{ foreground: undefined, exit: { code: 1, error: "exit status 1" } },
		);
	});
});

describe("portsOf", () => {
	it("decodes listeners and the partial flag", () => {
		const ports = Result.getOrThrow(portsOf(JSON.stringify({
			status: "partial",
			ports: [{ port: 4321, address: "::", protocol: "tcp", pid: 7 }],
		})));

		assert.deepStrictEqual(ports, {
			listeners: [{ port: 4321, address: "::", processIdentifier: 7 }],
			isPartial: true,
		});
	});

	it("reads a null port list as no listeners", () => {
		assert.deepStrictEqual(Result.getOrThrow(portsOf(`{"status":"ok","ports":null}`)), {
			listeners: [],
			isPartial: false,
		});
	});
});
