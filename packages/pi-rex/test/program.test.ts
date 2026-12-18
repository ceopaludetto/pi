import type { ExtensionAPI, ExtensionCommandContext, ExtensionToolContext } from "@earendil-works/pi-coding-agent";

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { assert, describe, it } from "@effect/vitest";
import { afterEach, beforeEach, vi } from "vite-plus/test";

import { fake } from "./support/fake";
import program from "~/program";

type Execution = { stdout: string; stderr: string; code: number; killed: boolean };

/** What `process` prints for a pane whose program still runs. */
const RUNNING = `{"last_exit":null}`;

/** A rex CLI that answers the calls a pane read and a watch make; the pane's agent never settles. */
const exec = vi.fn(async (_binary: string, commandArguments: string[]): Promise<Execution> => {
	const [command = "", sub = ""] = commandArguments;
	const succeed = (stdout: string): Execution => ({ stdout, stderr: "", code: 0, killed: false });

	if (command === "capture")
		return succeed("one\ntwo\n");

	if (command === "block" && sub === "ls") {
		return succeed(JSON.stringify({
			blocks: [{ block_id: "block:abc", label: "agent", creator_name: "com.superlogical.terminal" }],
		}));
	}

	if (commandArguments[4] === "program_status")
		return succeed(`{"records":[{"state":"working","updated_at":"2026-01-01T00:00:00Z","app":"pi"}]}`);

	return succeed(commandArguments[4] === "process" ? RUNNING : "");
});

const sendMessage = vi.fn();
const pi = fake<ExtensionAPI>({ exec, sendMessage });

const toolContext = fake<ExtensionToolContext>({ cwd: "/repo", hasUI: false });

function textOf(result: { content: { type: string; text?: string }[] }) {
	return result.content.map((block) => block.text ?? "").join("");
}

describe("program", () => {
	it("runs the rex tool through the Effect program", async () => {
		const started = program.start(pi);
		const result = await started.tool("rex", { action: "read", block: "block:abc", lines: 1 }, undefined, toolContext);

		assert.strictEqual(textOf(result), "[1 earlier lines omitted]\ntwo");

		await started.dispose();
	});

	it("turns an invalid request into an error whose message is written for the model", async () => {
		const started = program.start(pi);

		const rejection = await started.tool("rex", { action: "close" }, undefined, toolContext).then(
			() => "resolved",
			(error: Error) => error.message,
		);

		assert.strictEqual(rejection, "rex close: block is required: the label given at open, or a block id.");

		await started.dispose();
	});

	it("starts a watch at once, lists it with /background, and cancels it", async () => {
		const started = program.start(pi);
		const notify = vi.fn();
		const commandContext = fake<ExtensionCommandContext>({ ui: { notify } });
		const result = await started.tool("rex", { action: "watch", block: "agent", timeout: 60 }, undefined, toolContext);

		assert.strictEqual(textOf(result), "Watching agent.");

		await started.command("background", "", commandContext);

		assert.match(notify.mock.calls[0]?.[0], /^agent \d+s$/);

		await started.command("background", "cancel agent", commandContext);
		await started.command("background", "", commandContext);

		assert.strictEqual(notify.mock.calls[1]?.[0], "No background watches");

		await started.dispose();
	});

	it("watches several panes with blocks, one watch each", async () => {
		const started = program.start(pi);
		const notify = vi.fn();
		const commandContext = fake<ExtensionCommandContext>({ ui: { notify } });

		const result = await started.tool(
			"rex",
			{ action: "watch", blocks: ["agent", "other"], timeout: 60 },
			undefined,
			toolContext,
		);

		assert.strictEqual(textOf(result), "Watching agent, other.");

		await started.command("background", "", commandContext);

		assert.match(notify.mock.calls[0]?.[0], /^agent \d+s · other \d+s$/);

		await started.dispose();
	});
});

describe("program: sleep and /background", () => {
	beforeEach(() => {
		vi.stubEnv("REX_BLOCK", "block:pi");
		vi.stubEnv("REX_SESSION", "session:s");
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("sleeps in the background, and /background stops the sleep picked from a list", async () => {
		const started = program.start(pi);
		const select = vi.fn(async (_title: string, options: string[]) => options[0]);
		const notify = vi.fn();
		const result = await started.tool("rex", { action: "sleep", timeout: 60, label: "ci" }, undefined, toolContext);

		assert.include(textOf(result), "Sleeping as \"ci\" for 1m00s");

		await started.command("background", "", fake<ExtensionCommandContext>({ hasUI: true, ui: { select, notify } }));

		// The program runs on the real clock, so a slow machine may already have used a second of the sleep.
		assert.match(select.mock.calls[0]?.[1][0] ?? "", /^sleep ci \d+s, wakes in (?:1m00s|59s)$/);
		assert.deepStrictEqual(select.mock.calls[1]?.[1], ["Stop"]);

		await started.command("background", "", fake<ExtensionCommandContext>({ hasUI: true, ui: { select, notify } }));

		assert.strictEqual(notify.mock.calls[0]?.[0], "No background watches");

		await started.dispose();
	});

	it("focuses a watched pane picked in /background, and stops every entry with Stop all", async () => {
		const started = program.start(pi);
		const answers = ["agent", "Focus the pane", "Stop all"];
		const select = vi.fn(async (_title: string, options: string[]) => {
			const answer = answers.shift() ?? "";

			return options.find((option) => option.startsWith(answer));
		});

		const notify = vi.fn();
		const commandContext = fake<ExtensionCommandContext>({ hasUI: true, ui: { select, notify } });

		await started.tool("rex", { action: "watch", block: "agent", timeout: 60 }, undefined, toolContext);
		await started.tool("rex", { action: "sleep", timeout: 60 }, undefined, toolContext);
		await started.command("background", "", commandContext);

		assert.deepStrictEqual(select.mock.calls[1]?.[1], ["Stop", "Focus the pane"]);
		assert.deepInclude(exec.mock.calls.map(([, commandArguments]) => commandArguments), ["focus", "block:abc"]);

		await started.command("background", "", commandContext);

		assert.strictEqual(select.mock.calls[2]?.[1].at(-1), "Stop all");

		await started.command("background", "", commandContext);

		assert.strictEqual(select.mock.calls.length, 3);

		await started.dispose();
	});
});

/** What a pane whose agent reports no status prints for the calls a prompt start makes. */
function silent(commandArguments: string[]): string {
	if (commandArguments[0] === "run")
		return `{"window_id":"window:w","block_ids":["block:new"]}`;

	return commandArguments[4] === "program_status" ? `{"records":[]}` : "";
}

describe("program: open with prompt and watch", () => {
	// The program reads where pi runs from the environment when its services are built.
	beforeEach(() => {
		vi.stubEnv("REX_BLOCK", "block:pi");
		vi.stubEnv("REX_SESSION", "session:s");
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	/** A pane whose agent is idle until it gets its prompt (the enter key), then works. */
	function agentExec() {
		let entered = false;

		return vi.fn(async (_binary: string, commandArguments: string[]): Promise<Execution> => {
			const [command = ""] = commandArguments;
			const succeed = (stdout: string): Execution => ({ stdout, stderr: "", code: 0, killed: false });

			if (command === "send-key")
				entered = true;

			if (command === "run")
				return succeed(`{"window_id":"window:w","block_ids":["block:new"]}`);

			if (commandArguments[4] === "program_status") {
				return succeed(entered
					? `{"records":[{"state":"working","updated_at":"2026-01-01T00:00:05Z","app":"pi"}]}`
					: `{"records":[{"state":"idle","updated_at":"2026-01-01T00:00:00Z","app":"pi"}]}`);
			}

			return succeed(commandArguments[4] === "process" ? RUNNING : "");
		});
	}

	it("starts the agent with the prompt, then the watch, in one call", async () => {
		const agent = agentExec();
		const started = program.start(fake<ExtensionAPI>({ exec: agent, sendMessage }));
		const notify = vi.fn();
		const commandContext = fake<ExtensionCommandContext>({ ui: { notify } });

		const result = await started.tool(
			"rex",
			{ action: "open", command: "pi", label: "A1", cwd: "/tmp", prompt: "Go", watch: true, lines: 5, timeout: 60 },
			undefined,
			toolContext,
		);

		assert.include(textOf(result), "Opened tab \"A1\" (block:new)");
		assert.include(textOf(result), "Its agent took the prompt and started a turn.");
		assert.include(textOf(result), "Watching A1.");
		assert.deepInclude(result.details, { block: "block:new", label: "A1", prompted: true, watching: true });

		const typed = agent.mock.calls.flatMap(([, commandArguments]) =>
			commandArguments[0] === "send" ? [commandArguments.at(-1)] : []);

		assert.deepStrictEqual(typed, ["Go"]);

		await started.command("background", "", commandContext);

		assert.match(notify.mock.calls[0]?.[0], /^A1 \d+s$/);

		await started.dispose();
	});

	it("does not watch when the agent never takes the prompt", async () => {
		const silentExec = vi.fn(async (_binary: string, commandArguments: string[]): Promise<Execution> => ({
			stdout: silent(commandArguments),
			stderr: "",
			code: 0,
			killed: false,
		}));

		const started = program.start(fake<ExtensionAPI>({ exec: silentExec, sendMessage }));

		const notify = vi.fn();
		const commandContext = fake<ExtensionCommandContext>({ ui: { notify } });

		const rejection = await started.tool(
			"rex",
			{ action: "open", command: "pi", label: "A1", cwd: "/tmp", prompt: "Go", watch: true, startTimeout: 1 },
			undefined,
			toolContext,
		).then(() => "resolved", (error: Error) => error.message);

		assert.include(rejection, "opened \"A1\" (block:new), but its agent did not report idle within 1 s");

		await started.command("background", "", commandContext);

		assert.strictEqual(notify.mock.calls[0]?.[0], "No background watches");

		await started.dispose();
	});
});

describe("program: reply", () => {
	const reply = JSON.stringify({
		type: "message",
		timestamp: "2026-12-09T22:05:00.000Z",
		message: { role: "assistant", content: [{ type: "text", text: "DONE https://example.test/pull/17" }] },
	});

	let agentDirectory = "";

	beforeEach(async () => {
		agentDirectory = await mkdtemp(join(tmpdir(), "pi-rex-program-"));

		const sessions = join(agentDirectory, "sessions", "--work-pi--");

		await mkdir(sessions, { recursive: true });
		await writeFile(join(sessions, "2026-12-09T22-00-00-000Z_one.jsonl"), `${reply}\n`);

		vi.stubEnv("REX_BLOCK", "block:pi");
		vi.stubEnv("REX_SESSION", "session:s");
		vi.stubEnv("PI_CODING_AGENT_DIR", agentDirectory);
	});

	afterEach(async () => {
		vi.unstubAllEnvs();
		await rm(agentDirectory, { recursive: true, force: true });
	});

	const resume = JSON.stringify({
		records: [{ program: "pi", cwd: "/work/pi", chosen: true, command: ["pi", "--session", "one"] }],
	});

	const paneExec = vi.fn(async (_binary: string, commandArguments: string[]): Promise<Execution> => {
		const [command = "", sub = ""] = commandArguments;
		const succeed = (stdout: string): Execution => ({ stdout, stderr: "", code: 0, killed: false });

		if (command === "block" && sub === "ls") {
			return succeed(JSON.stringify({
				blocks: [{ block_id: "block:abc", label: "agent", creator_name: "com.superlogical.terminal" }],
			}));
		}

		if (commandArguments[4] === "program_status")
			return succeed(`{"records":[{"state":"done","updated_at":"2026-01-01T00:00:00Z","app":"pi"}]}`);

		return succeed(commandArguments[4] === "program_resume_records" ? resume : "");
	});

	it("reads the last message of a pane's Pi from the session file its resume command names", async () => {
		const started = program.start(fake<ExtensionAPI>({ exec: paneExec, sendMessage }));
		const result = await started.tool("rex", { action: "reply", block: "agent" }, undefined, toolContext);

		assert.include(textOf(result), "\"agent\" (block:abc): pi done. Last reply from 2026-12-09T22:05:00.000Z");
		assert.include(textOf(result), "(session one):");
		assert.isTrue(textOf(result).endsWith("DONE https://example.test/pull/17"));

		await started.dispose();
	});
});
