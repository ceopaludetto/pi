import type {
	ExtensionAPI,
	ExtensionCommandContext,
	ExtensionContext,
	ExtensionToolContext,
	ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import type { Host, Started } from "~/utilities/manifest";

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { assert, describe, it } from "@effect/vitest";
import { vi } from "vite-plus/test";

import { fake } from "../support/fake";
import { specification } from "~/configuration/specification";
import { defineExtension, register } from "~/utilities/manifest";

const sourceOf = (path: string) => readFileSync(fileURLToPath(new URL(`../../src/${path}`, import.meta.url)), "utf8");

/** What an extension entry may import before Pi's first paint: the manifest side, never Effect. */
const STARTUP_FILES = [
	"index.ts",
	"configuration/specification.ts",
	"configuration/parameters.ts",
	"configuration/settings.ts",
	"utilities/manifest.ts",
];

function fakeStarted(): Started<typeof specification> {
	return {
		event: vi.fn(),
		command: vi.fn(async () => {}),
		tool: vi.fn(async () => ({ content: [], details: undefined })),
		dispose: vi.fn(async () => {}),
	};
}

function fakeHost() {
	const registerTool = vi.fn();
	const registerCommand = vi.fn();
	const on = vi.fn();

	const host = fake<Host<ExtensionContext>>({ on, registerTool, registerCommand });

	return { host, registerTool, registerCommand, on };
}

describe("startup", () => {
	it("keeps Effect out of everything the extension entry loads", () => {
		for (const path of STARTUP_FILES)
			assert.notMatch(sourceOf(path), /from "(effect|@effect)\b/, path);
	});

	it("loads the program with a dynamic import", () => {
		assert.match(sourceOf("index.ts"), /import\("\.\/program"\)/);
	});
});

describe("register", () => {
	it("registers the rex tool and the /background command without loading the program", () => {
		const { host, registerTool, registerCommand, on } = fakeHost();
		const start = vi.fn(async () => fakeStarted());

		register(specification, host, start);

		assert.deepStrictEqual(registerTool.mock.calls.map(([tool]) => tool.name), ["rex"]);
		assert.deepStrictEqual(registerCommand.mock.calls.map(([name]) => name), ["background"]);
		assert.deepStrictEqual(on.mock.calls.map(([name]) => name), ["session_shutdown"]);
		assert.strictEqual(start.mock.calls.length, 0);
	});

	it("registers the tool with the specification's text, schema and sequential execution", () => {
		const { host, registerTool } = fakeHost();

		register(specification, host, async () => fakeStarted());

		const tool: ToolDefinition = registerTool.mock.calls[0]?.[0];

		assert.strictEqual(tool.label, "Rex");
		assert.strictEqual(tool.executionMode, "sequential");
		assert.strictEqual(tool.parameters, specification.tools.rex.parameters);
		assert.deepStrictEqual(tool.promptGuidelines, [...specification.tools.rex.promptGuidelines]);
	});

	it("loads the program on the first call, once, and passes the call through", async () => {
		const { host, registerTool } = fakeHost();
		const started = fakeStarted();
		const start = vi.fn(async () => started);

		register(specification, host, start);

		const tool: ToolDefinition = registerTool.mock.calls[0]?.[0];
		const context = fake<ExtensionToolContext>({ cwd: "/repo" });

		await tool.execute("call", { action: "list" }, undefined, undefined, context);
		await tool.execute("call", { action: "list" }, undefined, undefined, context);

		assert.strictEqual(start.mock.calls.length, 1);

		assert.deepStrictEqual((started.tool as ReturnType<typeof vi.fn>).mock.calls[0]?.slice(0, 2), [
			"rex",
			{ action: "list" },
		]);
	});

	it("passes /background through, and completes its argument", async () => {
		const { host, registerCommand } = fakeHost();
		const started = fakeStarted();

		register(specification, host, async () => started);

		const command = registerCommand.mock.calls[0]?.[1];
		const context = fake<ExtensionCommandContext>({});

		await command.handler("cancel all", context);

		assert.deepStrictEqual(command.getArgumentCompletions("ca"), [{ value: "cancel", label: "cancel" }]);
		assert.deepStrictEqual(command.getArgumentCompletions("x"), []);

		assert.deepStrictEqual(
			(started.command as ReturnType<typeof vi.fn>).mock.calls[0],
			["background", "cancel all", context],
		);
	});

	it("disposes the program on session_shutdown only when it was started", async () => {
		const idle = fakeHost();

		register(specification, idle.host, async () => fakeStarted());
		await idle.on.mock.calls[0]?.[1]();

		const busy = fakeHost();
		const started = fakeStarted();

		register(specification, busy.host, async () => started);
		await busy.registerTool.mock.calls[0]?.[0].execute("call", { action: "list" }, undefined, undefined, {});
		await busy.on.mock.calls[0]?.[1]();

		assert.strictEqual((started.dispose as ReturnType<typeof vi.fn>).mock.calls.length, 1);
	});
});

describe("defineExtension", () => {
	it("registers on Pi and loads the program with the loader it was given", async () => {
		const registerTool = vi.fn();
		const registerCommand = vi.fn();
		const on = vi.fn();
		const pi = fake<ExtensionAPI>({ registerTool, registerCommand, on });
		const start = vi.fn((_pi: ExtensionAPI) => fakeStarted());
		const load = vi.fn(async () => ({ default: { start } }));

		defineExtension(specification, load)(pi);

		assert.strictEqual(load.mock.calls.length, 0);
		assert.strictEqual(registerTool.mock.calls.length, 1);

		await registerTool.mock.calls[0]?.[0].execute("call", { action: "list" }, undefined, undefined, {});

		assert.strictEqual(load.mock.calls.length, 1);
		assert.strictEqual(start.mock.calls[0]?.[0], pi);
	});
});
